package com.example.data.repository

import android.content.Context
import com.example.R
import com.example.data.model.BoardRecord
import com.example.data.model.DailyWorkLog
import com.example.data.model.ImbDefectItem
import com.example.data.model.Product
import com.example.data.model.Project
import com.example.data.model.ShippedProduct
import com.example.data.model.Technician
import com.example.data.util.OperationType
import com.example.data.util.handleFirestoreError
import com.google.firebase.Firebase
import com.google.firebase.Timestamp
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class QcRepository(private val db: FirebaseFirestore) {

    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private val auth = Firebase.auth

    private fun requireUserId(): String {
        return auth.currentUser?.uid ?: "offline_technician"
    }

    // --- PRODUCTS ---
    fun observeProducts(): Flow<List<Product>> = callbackFlow {
        val path = "products"
        val listener = db.collection(path)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    handleFirestoreError(error, OperationType.LIST, path)
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                if (snapshot != null) {
                    val products = snapshot.documents.mapNotNull { doc ->
                        val p = doc.toObject(Product::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        p?.let {
                            val orderVal = if (it.order > 0) it.order else if (it.orderIndex > 0) it.orderIndex else 999
                            val stepsVal = if (it.steps.isNotEmpty()) it.steps else if (it.stages.isNotEmpty()) it.stages else listOf("SMT", "Through-Hole (THT)", "Function (الفحص الوظيفي)")
                            it.copy(order = orderVal, steps = stepsVal)
                        }
                    }.sortedBy { it.order }
                    trySend(products)
                }
            }
        awaitClose { listener.remove() }
    }

    suspend fun seedInitialDataIfNeeded() {
        // 1. Products seeding and migration
        try {
            val snapshot = db.collection("products").limit(1).get().await()
            if (snapshot.isEmpty) {
                val initialProductNames = listOf(
                    "IMB-142", "ODC-341", "IOTC-1041", "FRB", "FCT-941",
                    "FCT Power", "OMM Power", "OMM-351", "OMM-851", "OMM EXT",
                    "OAM-251", "OAM-250", "OAM-252", "ODM-250"
                )
                initialProductNames.forEachIndexed { index, name ->
                    val docRef = db.collection("products").document()
                    val data = mapOf(
                        "name" to name,
                        "steps" to listOf("SMT", "Through-Hole (THT)", "Function (الفحص الوظيفي)"),
                        "stages" to listOf("SMT", "Through-Hole (THT)", "Function (الفحص الوظيفي)"),
                        "order" to index + 1,
                        "orderIndex" to index + 1,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                    docRef.set(data).await()
                }
            } else {
                for (doc in db.collection("products").get().await().documents) {
                    try {
                        val currentSteps = (doc.get("steps") as? List<*>) ?: (doc.get("stages") as? List<*>) ?: emptyList<Any>()
                        if (currentSteps.none { it.toString().contains("Function") || it.toString().contains("الوظيفي") }) {
                            val updatedSteps = currentSteps.map { it.toString() } + "Function (الفحص الوظيفي)"
                            val updateMap = mutableMapOf<String, Any>(
                                "steps" to updatedSteps,
                                "stages" to updatedSteps,
                                "updatedAt" to FieldValue.serverTimestamp()
                            )
                            if (doc.get("order") == null) {
                                val ord = (doc.get("orderIndex") as? Number)?.toInt() ?: 1
                                updateMap["order"] = ord
                            }
                            doc.reference.update(updateMap).await()
                        }
                    } catch (e: Exception) {
                        android.util.Log.w("QcRepository", "Product migration skipped for ${doc.id}: ${e.message}")
                    }
                }
            }
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "products/seed")
        }

        // 2. Projects: Kept clean without hardcoded projects as requested
        // User creates projects freely or enters custom project names


        // 3. Technicians seeding and migration
        try {
            val techSnapshot = db.collection("technicians").get().await()
            if (techSnapshot.isEmpty) {
                val initialTechs = listOf(
                    Triple("المهندس / مشرف قسم الجودة", "qc_engineer", "1234"),
                    Triple("نعيمة (Naema)", "technician", "1111"),
                    Triple("اشرقت (Ashraqat)", "technician", "2222"),
                    Triple("اسماء (Asmaa)", "technician", "3333")
                )
                initialTechs.forEach { (name, role, pin) ->
                    val docRef = db.collection("technicians").document()
                    val data = mapOf(
                        "name" to name,
                        "role" to role,
                        "pin" to pin,
                        "active" to true,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                    docRef.set(data).await()
                }
            } else {
                for (doc in techSnapshot.documents) {
                    try {
                        val currentName = doc.getString("name") ?: ""
                        if (currentName.contains("المهندس المشرف") && currentName != "المهندس / مشرف قسم الجودة") {
                            doc.reference.update(
                                mapOf(
                                    "name" to "المهندس / مشرف قسم الجودة",
                                    "updatedAt" to FieldValue.serverTimestamp()
                                )
                            ).await()
                        }
                        if (currentName.contains("أحمد محمود") || currentName == "فني 1" || currentName == "نعيمة (فني 1)") {
                            doc.reference.update(
                                mapOf(
                                    "name" to "نعيمة (Naema)",
                                    "updatedAt" to FieldValue.serverTimestamp()
                                )
                            ).await()
                        }
                        if (currentName.contains("عمر طارق") || currentName == "فني 3" || currentName == "أشرقت (فني 3)") {
                            doc.reference.update(
                                mapOf(
                                    "name" to "اشرقت (Ashraqat)",
                                    "updatedAt" to FieldValue.serverTimestamp()
                                )
                            ).await()
                        }
                        if (currentName.contains("كريم حسن") || currentName == "فني 2" || currentName == "سلمى (فني 2)") {
                            doc.reference.update(
                                mapOf(
                                    "name" to "اسماء (Asmaa)",
                                    "updatedAt" to FieldValue.serverTimestamp()
                                )
                            ).await()
                        }
                    } catch (e: Exception) {
                        android.util.Log.w("QcRepository", "Technician migration skipped for ${doc.id}: ${e.message}")
                    }
                }
            }
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "technicians/seed")
        }
    }

    suspend fun addProduct(name: String, steps: List<String>, order: Int) {
        requireUserId()
        val path = "products"
        try {
            val docRef = db.collection(path).document()
            val payload = mapOf(
                "name" to name,
                "steps" to steps,
                "stages" to steps,
                "order" to order,
                "orderIndex" to order,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            throw e
        }
    }

    suspend fun updateProduct(product: Product) {
        requireUserId()
        require(product.id.isNotBlank())
        val path = "products/${product.id}"
        val docRef = db.collection("products").document(product.id)
        try {
            val payload = mapOf(
                "name" to product.name,
                "steps" to product.steps,
                "stages" to product.steps,
                "order" to product.order,
                "orderIndex" to product.order,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.update(payload).await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            throw e
        }
    }

    suspend fun deleteProduct(productId: String) {
        requireUserId()
        val path = "products/$productId"
        try {
            db.collection("products").document(productId).delete().await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            throw e
        }
    }

    // --- BOARD RECORDS ---
    fun observeBoardRecords(): Flow<List<BoardRecord>> = callbackFlow {
        val path = "board_records"
        val listener = db.collection(path)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    handleFirestoreError(error, OperationType.LIST, path)
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                if (snapshot != null) {
                    val records = snapshot.documents.mapNotNull { doc ->
                        doc.toObject(BoardRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    }
                    trySend(records)
                }
            }
        awaitClose { listener.remove() }
    }

    suspend fun addBoardRecord(record: BoardRecord) {
        val uid = requireUserId()
        val path = "board_records"
        try {
            val cleanSerial = record.boardSerial.trim()
            val anyUnconfirmed = record.checklist.any { map ->
                val notes = map["notes"] as? String ?: ""
                val confirmed = map["isModifiedConfirmed"] as? Boolean ?: false
                notes.isNotBlank() && !confirmed
            }
            val status = if (record.isCompleted || !anyUnconfirmed) "تم الفحص" else "جاري الفحص"

            val existingSnap = if (cleanSerial.isNotBlank()) {
                db.collection(path).whereEqualTo("boardSerial", cleanSerial).limit(1).get().await()
            } else null

            if (existingSnap != null && !existingSnap.isEmpty) {
                val doc = existingSnap.documents.first()
                val existing = doc.toObject(BoardRecord::class.java) ?: BoardRecord()
                val mergedChecklist = existing.checklist.toMutableList()
                record.checklist.forEach { newItem ->
                    val newStep = newItem["stepName"] as? String ?: ""
                    val newId = newItem["id"] as? String ?: ""
                    val idx = mergedChecklist.indexOfFirst { old ->
                        (newId.isNotBlank() && (old["id"] as? String) == newId) ||
                            (newStep.isNotBlank() && (old["stepName"] as? String) == newStep)
                    }
                    if (idx >= 0) mergedChecklist[idx] = newItem else mergedChecklist.add(newItem)
                }
                val mergedNotes = listOfNotNull(
                    existing.generalNotes.takeIf { it.isNotBlank() },
                    record.generalNotes.takeIf { it.isNotBlank() && !existing.generalNotes.contains(it) }
                ).joinToString("\n• ")
                val mergedTags = (existing.tags + record.tags).distinct()
                val mergedPhotos = (existing.photos + record.photos).distinct()
                val mergedVoices = (existing.voiceNotes + record.voiceNotes).distinct()
                val mergedCompleted = record.isCompleted && !anyUnconfirmed

                val updatePayload = mutableMapOf<String, Any>(
                    "productId" to record.productId.ifBlank { existing.productId },
                    "productName" to record.productName.ifBlank { existing.productName },
                    "boardSerial" to cleanSerial,
                    "projectId" to record.projectId.ifBlank { existing.projectId },
                    "projectName" to record.projectName.ifBlank { existing.projectName },
                    "inspectionStatus" to status,
                    "checklist" to mergedChecklist,
                    "tags" to mergedTags,
                    "generalNotes" to mergedNotes,
                    "photos" to mergedPhotos,
                    "voiceNotes" to mergedVoices,
                    "isCompleted" to mergedCompleted,
                    "technicianName" to record.technicianName.ifBlank { existing.technicianName },
                    "technicianId" to record.technicianId.ifBlank { existing.technicianId },
                    "updatedAt" to FieldValue.serverTimestamp(),
                    "modifiedTime" to FieldValue.serverTimestamp()
                )
                if (record.exitTime != null) {
                    updatePayload["exitTime"] = record.exitTime
                }
                doc.reference.update(updatePayload).await()
            } else {
                val docRef = db.collection(path).document()
                val payload = mutableMapOf<String, Any>(
                    "productId" to record.productId,
                    "productName" to record.productName,
                    "boardSerial" to cleanSerial,
                    "projectId" to record.projectId,
                    "projectName" to record.projectName,
                    "inspectionStatus" to status,
                    "entryTime" to (record.entryTime ?: Timestamp.now()),
                    "checklist" to record.checklist,
                    "tags" to record.tags,
                    "generalNotes" to record.generalNotes,
                    "photos" to record.photos,
                    "voiceNotes" to record.voiceNotes,
                    "isCompleted" to record.isCompleted,
                    "technicianName" to record.technicianName,
                    "technicianId" to record.technicianId,
                    "userId" to uid,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp(),
                    "modifiedTime" to (record.modifiedTime ?: FieldValue.serverTimestamp())
                )
                if (record.exitTime != null) {
                    payload["exitTime"] = record.exitTime
                }

                docRef.set(payload).await()
            }

            // Record automatically to consolidated Daily Work Log
            addWorkLogEntry(
                actionType = if (record.isCompleted) "اكتمال فحص بوردة" else "تحديث فحص بوردة",
                boardSerial = cleanSerial,
                productName = record.productName,
                projectName = record.projectName,
                technicianName = record.technicianName,
                details = "حالة [$status] - ${record.generalNotes.ifBlank { "تم تحديث بيانات الفحص" }}"
            )
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            throw e
        }
    }

    suspend fun updateBoardRecord(record: BoardRecord) {
        requireUserId()
        require(record.id.isNotBlank())
        val path = "board_records/${record.id}"
        val docRef = db.collection("board_records").document(record.id)
        try {
            val anyUnconfirmed = record.checklist.any { map ->
                val notes = map["notes"] as? String ?: ""
                val confirmed = map["isModifiedConfirmed"] as? Boolean ?: false
                notes.isNotBlank() && !confirmed
            }
            val status = if (record.isCompleted || !anyUnconfirmed) "تم الفحص" else "جاري الفحص"

            val payload = mutableMapOf<String, Any>(
                "productId" to record.productId,
                "productName" to record.productName,
                "boardSerial" to record.boardSerial,
                "projectId" to record.projectId,
                "projectName" to record.projectName,
                "inspectionStatus" to status,
                "entryTime" to (record.entryTime ?: Timestamp.now()),
                "checklist" to record.checklist,
                "tags" to record.tags,
                "generalNotes" to record.generalNotes,
                "photos" to record.photos,
                "voiceNotes" to record.voiceNotes,
                "isCompleted" to record.isCompleted,
                "technicianName" to record.technicianName,
                "technicianId" to record.technicianId,
                "userId" to record.userId,
                "updatedAt" to FieldValue.serverTimestamp(),
                "modifiedTime" to FieldValue.serverTimestamp()
            )
            if (record.exitTime != null) {
                payload["exitTime"] = record.exitTime
            }

            docRef.set(payload).await()

            // Record to Daily Work Log
            addWorkLogEntry(
                actionType = if (status == "تم الفحص") "تأكيد تعديل وفحص" else "تعديل وملاحظات بوردة",
                boardSerial = record.boardSerial,
                productName = record.productName,
                projectName = record.projectName,
                technicianName = record.technicianName,
                details = "تحديث الفحص إلى [$status] - الملاحظات: ${record.generalNotes.ifBlank { "تم تأكيد التعديلات على المراحل" }}"
            )
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            throw e
        }
    }

    suspend fun deleteBoardRecord(recordId: String) {
        requireUserId()
        val path = "board_records/$recordId"
        try {
            db.collection("board_records").document(recordId).delete().await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            throw e
        }
    }

    // --- 3D PCB DEFECTS & MAINTENANCE (ALL BOARD MODELS) ---
    suspend fun upsertImbDefect(
        boardSerial: String,
        productId: String,
        productName: String = "IMB-142",
        defect: ImbDefectItem,
        technician: Technician
    ) {
        val uid = requireUserId()
        val cleanSerial = boardSerial.trim()
        val cleanProductName = productName.ifBlank { "IMB-142" }
        require(cleanSerial.isNotBlank()) { "يرجى إدخال سيريال البوردة أولاً" }
        val path = "board_records"

        try {
            val existingSnap = db.collection(path)
                .whereEqualTo("boardSerial", cleanSerial)
                .limit(1)
                .get()
                .await()

            val nowStr = java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.getDefault())
                .format(java.util.Date())

            val enrichedDefect = defect.copy(
                id = defect.id.ifBlank { "def_${System.currentTimeMillis()}" },
                loggedBy = defect.loggedBy.ifBlank { technician.name },
                loggedAt = defect.loggedAt.ifBlank { nowStr },
                status = "قيد الإصلاح"
            )

            if (existingSnap.isEmpty) {
                val docRef = db.collection(path).document()
                val newChecklist = listOf(enrichedDefect.toChecklistMap())
                val tags = listOf("3D-PCB", "3D-IMB", enrichedDefect.section.take(32))
                val payload = mapOf(
                    "productId" to productId.ifBlank { "prod_imb_142" },
                    "productName" to cleanProductName,
                    "boardSerial" to cleanSerial,
                    "projectId" to "",
                    "projectName" to "فحص $cleanProductName ثلاثي الأبعاد",
                    "inspectionStatus" to "قيد الإصلاح",
                    "entryTime" to Timestamp.now(),
                    "modifiedTime" to FieldValue.serverTimestamp(),
                    "checklist" to newChecklist,
                    "tags" to tags,
                    "generalNotes" to "• [$nowStr - ${technician.name}] عطل: ${enrichedDefect.componentName} (${enrichedDefect.defectAction})",
                    "photos" to emptyList<String>(),
                    "voiceNotes" to emptyList<String>(),
                    "isCompleted" to false,
                    "technicianName" to technician.name,
                    "technicianId" to technician.id,
                    "userId" to uid,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                docRef.set(payload).await()
            } else {
                val doc = existingSnap.documents.first()
                val existingRecord = doc.toObject(BoardRecord::class.java) ?: BoardRecord()
                val updatedChecklist = existingRecord.checklist.toMutableList()
                updatedChecklist.add(enrichedDefect.toChecklistMap())
                val updatedTags = (existingRecord.tags + listOf("3D-PCB", "3D-IMB")).distinct()
                val newNoteLine = "• [$nowStr - ${technician.name}] عطل: ${enrichedDefect.componentName} (${enrichedDefect.defectAction})"
                val mergedNotes = listOf(newNoteLine, existingRecord.generalNotes)
                    .filter { it.isNotBlank() }
                    .joinToString("\n")
                    .take(2400)

                val updatePayload = mapOf(
                    "productId" to productId.ifBlank { existingRecord.productId },
                    "productName" to cleanProductName,
                    "checklist" to updatedChecklist,
                    "tags" to updatedTags,
                    "inspectionStatus" to "قيد الإصلاح",
                    "isCompleted" to false,
                    "technicianName" to technician.name,
                    "modifiedTime" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp(),
                    "generalNotes" to mergedNotes
                )
                doc.reference.update(updatePayload).await()
            }

            addWorkLogEntry(
                actionType = "تسجيل عطل 3D",
                boardSerial = cleanSerial,
                productName = cleanProductName,
                projectName = "فحص 3D PCB",
                technicianName = technician.name,
                stageName = enrichedDefect.section,
                details = buildString {
                    append("المكون: ${enrichedDefect.componentName}")
                    if (enrichedDefect.channelType.isNotBlank()) {
                        append(" | الوضع: ${enrichedDefect.channelType}")
                    }
                    append(" | الإجراء: ${enrichedDefect.defectAction}")
                }
            )
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            throw e
        }
    }

    suspend fun markImbDefectRepaired(
        boardRecordId: String,
        defectId: String,
        technician: Technician
    ) {
        requireUserId()
        require(boardRecordId.isNotBlank())
        val path = "board_records/$boardRecordId"
        val docRef = db.collection("board_records").document(boardRecordId)

        try {
            val snap = docRef.get().await()
            val record = snap.toObject(BoardRecord::class.java) ?: return
            val nowStr = java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.getDefault())
                .format(java.util.Date())

            var repairedCompName = ""
            var repairedAction = ""
            val updatedChecklist = record.checklist.map { item ->
                val itemId = item["id"] as? String ?: ""
                if (itemId == defectId) {
                    repairedCompName = item["componentName"] as? String ?: (item["stepName"] as? String ?: "")
                    repairedAction = item["defectAction"] as? String ?: (item["notes"] as? String ?: "")
                    item.toMutableMap().apply {
                        this["status"] = "تم الإصلاح"
                        this["isDone"] = true
                        this["isModifiedConfirmed"] = true
                        this["repairedBy"] = technician.name
                        this["repairedAt"] = nowStr
                    }
                } else {
                    item
                }
            }

            val allDone = updatedChecklist.all { item ->
                val st = item["status"] as? String
                val confirmed = item["isModifiedConfirmed"] as? Boolean ?: false
                st == "تم الإصلاح" || confirmed
            }

            val newStatus = if (allDone) "تم الإصلاح" else "قيد الإصلاح"
            val repairLine = "• [$nowStr - ${technician.name}] إصلاح: $repairedCompName ($repairedAction)"
            val mergedNotes = listOf(repairLine, record.generalNotes)
                .filter { it.isNotBlank() }
                .joinToString("\n")
                .take(2400)
            val updateMap = mutableMapOf<String, Any>(
                "checklist" to updatedChecklist,
                "inspectionStatus" to newStatus,
                "isCompleted" to allDone,
                "generalNotes" to mergedNotes,
                "modifiedTime" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (allDone) {
                updateMap["exitTime"] = FieldValue.serverTimestamp()
            }

            docRef.update(updateMap).await()

            addWorkLogEntry(
                actionType = "إصلاح عطل 3D",
                boardSerial = record.boardSerial,
                productName = record.productName.ifBlank { "IMB-142" },
                projectName = record.projectName.ifBlank { "صفحة الصيانة" },
                technicianName = technician.name,
                stageName = "الصيانة",
                details = "تم إصلاح [$repairedCompName - $repairedAction] بواسطة ${technician.name} ($nowStr) | الحالة: $newStatus"
            )
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            throw e
        }
    }

    // --- PROJECTS ---
    fun observeProjects(): Flow<List<Project>> = callbackFlow {
        val path = "projects"
        val listener = db.collection(path)
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    handleFirestoreError(error, OperationType.LIST, path)
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                if (snapshot != null) {
                    val projects = snapshot.documents.mapNotNull { doc ->
                        doc.toObject(Project::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    }
                    trySend(projects)
                }
            }
        awaitClose { listener.remove() }
    }

    suspend fun addProject(name: String, code: String, description: String, clientOrLocation: String, targetUnits: Int) {
        requireUserId()
        val path = "projects"
        try {
            val docRef = db.collection(path).document()
            val payload = mapOf(
                "name" to name,
                "code" to code,
                "description" to description,
                "clientOrLocation" to clientOrLocation,
                "status" to "نشط",
                "targetUnits" to targetUnits,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()

            addWorkLogEntry(
                actionType = "إنشاء مشروع جديد",
                boardSerial = "-",
                productName = "-",
                projectName = name,
                technicianName = auth.currentUser?.displayName ?: "إدارة الجودة",
                details = "تم إنشاء المشروع الجديد: $name ($code) - المستهدف: $targetUnits بوردة"
            )
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            throw e
        }
    }

    suspend fun updateProject(project: Project) {
        requireUserId()
        require(project.id.isNotBlank())
        val path = "projects/${project.id}"
        try {
            db.collection("projects").document(project.id).set(project.copy(updatedAt = null)).await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            throw e
        }
    }

    suspend fun deleteProject(projectId: String) {
        requireUserId()
        val path = "projects/$projectId"
        try {
            db.collection("projects").document(projectId).delete().await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            throw e
        }
    }

    // --- DAILY WORK LOG ---
    fun observeDailyWorkLogs(): Flow<List<DailyWorkLog>> = callbackFlow {
        val path = "daily_work_logs"
        val listener = db.collection(path)
            .orderBy("timestamp", Query.Direction.DESCENDING)
            .limit(250)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    handleFirestoreError(error, OperationType.LIST, path)
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                if (snapshot != null) {
                    val logs = snapshot.documents.mapNotNull { doc ->
                        doc.toObject(DailyWorkLog::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    }
                    trySend(logs)
                }
            }
        awaitClose { listener.remove() }
    }

    suspend fun addWorkLogEntry(
        actionType: String,
        boardSerial: String,
        productName: String,
        projectName: String,
        technicianName: String,
        details: String,
        stageName: String = ""
    ) {
        val path = "daily_work_logs"
        try {
            val cleanSerial = boardSerial.trim()
            val dateKey = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.getDefault()).format(java.util.Date())
            val timeStr = java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.getDefault()).format(java.util.Date())

            if (cleanSerial.isNotBlank() && cleanSerial != "-") {
                val safeKey = cleanSerial.lowercase().replace(Regex("[^a-z0-9_\\-\\u0600-\\u06FF]+"), "_")
                val docRef = db.collection(path).document("board_$safeKey")
                val existingSnap = docRef.get().await()
                val newBullet = "• [$timeStr - $technicianName] $actionType: $details"

                val mergedDetails = if (existingSnap.exists()) {
                    val prev = existingSnap.getString("details") ?: ""
                    val prevLines = prev.lines().filter { it.isNotBlank() && it != newBullet }
                    (listOf(newBullet) + prevLines).joinToString("\n").take(2600)
                } else {
                    newBullet
                }

                val existingProduct = if (existingSnap.exists()) existingSnap.getString("productName") ?: "" else ""
                val existingProject = if (existingSnap.exists()) existingSnap.getString("projectName") ?: "" else ""

                val payload = mapOf(
                    "actionType" to actionType,
                    "boardSerial" to cleanSerial,
                    "productName" to productName.ifBlank { existingProduct.ifBlank { "-" } },
                    "projectName" to projectName.ifBlank { existingProject.ifBlank { "-" } },
                    "technicianName" to technicianName,
                    "details" to mergedDetails,
                    "stageName" to stageName,
                    "dateKey" to dateKey,
                    "timestamp" to FieldValue.serverTimestamp()
                )
                docRef.set(payload).await()
            } else {
                val docRef = db.collection(path).document()
                val payload = mapOf(
                    "actionType" to actionType,
                    "boardSerial" to cleanSerial.ifBlank { "-" },
                    "productName" to productName,
                    "projectName" to projectName,
                    "technicianName" to technicianName,
                    "details" to details,
                    "stageName" to stageName,
                    "dateKey" to dateKey,
                    "timestamp" to FieldValue.serverTimestamp()
                )
                docRef.set(payload).await()
            }
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
        }
    }

    suspend fun addDailyNote(
        technicianName: String,
        note: String,
        title: String = "ملاحظة يومية",
        boardSerial: String = "-",
        productName: String = "-",
        projectName: String = "-"
    ) {
        addWorkLogEntry(
            actionType = "ملاحظة يومية",
            boardSerial = boardSerial,
            productName = productName,
            projectName = projectName,
            technicianName = technicianName,
            details = if (title.isNotBlank()) "[$title] $note" else note
        )
    }

    // --- SHIPPED PRODUCTS ---
    fun observeShippedProducts(): Flow<List<ShippedProduct>> = callbackFlow {
        val path = "shipped_products"
        val listener = db.collection(path)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    handleFirestoreError(error, OperationType.LIST, path)
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                if (snapshot != null) {
                    val shipped = snapshot.documents.mapNotNull { doc ->
                        doc.toObject(ShippedProduct::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    }
                    trySend(shipped)
                }
            }
        awaitClose { listener.remove() }
    }

    suspend fun addShippedProduct(shipped: ShippedProduct) {
        val uid = requireUserId()
        val path = "shipped_products"
        try {
            val docRef = db.collection(path).document()
            val payload = mapOf(
                "productId" to shipped.productId,
                "productName" to shipped.productName,
                "quantity" to shipped.quantity,
                "projectName" to shipped.projectName,
                "shippedDate" to (shipped.shippedDate ?: Timestamp.now()),
                "dayOfWeek" to shipped.dayOfWeek,
                "technicianName" to shipped.technicianName,
                "userId" to uid,
                "notes" to shipped.notes,
                "photo" to shipped.photo,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            throw e
        }
    }

    suspend fun deleteShippedProduct(shippedId: String) {
        requireUserId()
        val path = "shipped_products/$shippedId"
        try {
            db.collection("shipped_products").document(shippedId).delete().await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            throw e
        }
    }

    // --- TECHNICIANS ---
    fun observeTechnicians(): Flow<List<Technician>> = callbackFlow {
        val path = "technicians"
        val listener = db.collection(path)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    handleFirestoreError(error, OperationType.LIST, path)
                    trySend(emptyList())
                    return@addSnapshotListener
                }
                if (snapshot != null) {
                    val techs = snapshot.documents.mapNotNull { doc ->
                        doc.toObject(Technician::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    }
                    trySend(techs)
                }
            }
        awaitClose { listener.remove() }
    }

    suspend fun addTechnician(name: String, role: String, pin: String) {
        requireUserId()
        val path = "technicians"
        try {
            val docRef = db.collection(path).document()
            val payload = mapOf(
                "name" to name,
                "role" to role,
                "pin" to pin,
                "active" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            throw e
        }
    }

    suspend fun updateTechnician(technician: Technician) {
        requireUserId()
        require(technician.id.isNotBlank())
        val path = "technicians/${technician.id}"
        val docRef = db.collection("technicians").document(technician.id)
        try {
            docRef.set(technician.copy(updatedAt = null)).await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            throw e
        }
    }

    suspend fun deleteTechnician(technicianId: String) {
        requireUserId()
        val path = "technicians/$technicianId"
        try {
            db.collection("technicians").document(technicianId).delete().await()
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            throw e
        }
    }

    // --- CLEAN SLATE RESET (REMOVE ALL TEST RECORDS & MAINTENANCE DATA) ---
    suspend fun clearAllTestRecords() {
        requireUserId()
        val collectionsToClear = listOf("board_records", "daily_work_logs", "projects", "shipped_products")
        for (col in collectionsToClear) {
            try {
                val snap = db.collection(col).get().await()
                for (doc in snap.documents) {
                    try {
                        doc.reference.delete().await()
                    } catch (e: Exception) {
                        android.util.Log.w("QcRepository", "Failed to delete $col/${doc.id}: ${e.message}")
                    }
                }
            } catch (e: Exception) {
                handleFirestoreError(e, OperationType.DELETE, col)
            }
        }
    }
}
