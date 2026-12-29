package com.example.ui.product

import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.BoardRecord
import com.example.data.model.ChecklistItem
import com.example.data.model.Product
import com.example.data.model.Project
import com.example.data.model.Technician
import com.example.ui.common.PhotoUtils
import com.example.ui.common.PhotoViewerDialog
import com.example.ui.common.VoiceNoteWidget
import com.example.ui.theme.AccentGold
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.StatusRework
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StatusWarning
import com.example.ui.theme.WarmYellowSecondary
import com.google.firebase.Timestamp
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RecordDetailDialog(
    product: Product,
    existingRecord: BoardRecord? = null,
    projects: List<Project> = emptyList(),
    currentTechnician: Technician,
    onDismiss: () -> Unit,
    onSaveRecord: (BoardRecord) -> Unit,
    onDeleteRecord: ((String) -> Unit)? = null
) {
    val context = LocalContext.current
    val dateFormat = remember { SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()) }

    // Open editing & maintenance access for all technicians
    val isEngineer = true
    val canEdit = true

    var boardSerial by remember { mutableStateOf(existingRecord?.boardSerial ?: "") }
    var projectNameInput by remember {
        mutableStateOf(
            existingRecord?.projectName ?: projects.firstOrNull { it.id == existingRecord?.projectId }?.name ?: ""
        )
    }

    // Dates
    var entryDate by remember { mutableStateOf(existingRecord?.entryTime?.toDate() ?: Date()) }
    var modifiedDate by remember { mutableStateOf(existingRecord?.modifiedTime?.toDate() ?: Date()) }
    var exitDate by remember { mutableStateOf(existingRecord?.exitTime?.toDate()) }

    // Stages checklist: standardizing SMT, Through-Hole, and Function (الفحص الوظيفي)
    val initialChecklist = remember {
        if (existingRecord != null && existingRecord.checklist.isNotEmpty()) {
            existingRecord.checklist.map { ChecklistItem.fromMap(it) }
        } else {
            val steps = if (product.steps.isNotEmpty()) {
                product.steps
            } else {
                listOf("SMT", "Through-Hole (THT)", "Function (الفحص الوظيفي)")
            }
            steps.map { step ->
                ChecklistItem(stepName = step, isDone = false, notes = "", isModifiedConfirmed = false)
            }
        }
    }
    val checklistItems = remember { mutableStateListOf<ChecklistItem>().apply { addAll(initialChecklist) } }

    // Fast Tags
    val defaultTags = listOf("إعادة لحام", "تغيير كومبوننت", "شورت / قفلة", "تنظيف فلكس", "مسار مقطوع", "فحص وظيفي", "قطبية خاطئة")
    val selectedTags = remember {
        mutableStateListOf<String>().apply {
            if (existingRecord != null) addAll(existingRecord.tags)
        }
    }

    var generalNotes by remember { mutableStateOf(existingRecord?.generalNotes ?: "") }

    val photosList = remember {
        mutableStateListOf<String>().apply {
            if (existingRecord != null) addAll(existingRecord.photos)
        }
    }

    val voiceNotesList = remember {
        mutableStateListOf<String>().apply {
            if (existingRecord != null) addAll(existingRecord.voiceNotes)
        }
    }

    var isCompleted by remember {
        mutableStateOf(
            existingRecord?.isCompleted ?: (existingRecord?.inspectionStatus == "تم الفحص" || existingRecord?.inspectionStatus == "تم الإصلاح")
        )
    }
    var viewingPhoto by remember { mutableStateOf<String?>(null) }
    var showDeleteConfirm by remember { mutableStateOf(false) }

    // Dynamic Inspection/Repair Status:
    // If completed or all notes are confirmed repaired, it moves to "تم الإصلاح / تم الفحص".
    // Otherwise it remains in "قيد الإصلاح".
    val anyUnconfirmedNotes = checklistItems.any { it.notes.isNotBlank() && !it.isModifiedConfirmed }
    val isRepairedOrPassed = isCompleted || (!anyUnconfirmedNotes && checklistItems.isNotEmpty() && checklistItems.all { it.isDone })
    val currentDisplayStatus = if (isRepairedOrPassed) "تم الإصلاح / تم الفحص" else "قيد الإصلاح"

    // Helper to build and save the record
    val saveCurrentState: (Boolean) -> Unit = { markFullyRepaired ->
        if (boardSerial.isNotBlank()) {
            val finalChecklist = if (markFullyRepaired) {
                checklistItems.map { it.copy(isDone = true, isModifiedConfirmed = true) }
            } else {
                checklistItems.toList()
            }
            val finalIsCompleted = markFullyRepaired || isCompleted
            val finalExitDate = if (finalIsCompleted && exitDate == null) Date() else exitDate
            val finalStatus = if (finalIsCompleted) "تم الإصلاح" else "قيد الإصلاح"

            val record = BoardRecord(
                id = existingRecord?.id ?: "",
                productId = product.id,
                productName = product.name,
                boardSerial = boardSerial.trim(),
                projectId = projects.firstOrNull { it.name == projectNameInput.trim() }?.id ?: existingRecord?.projectId ?: "",
                projectName = projectNameInput.trim(),
                inspectionStatus = finalStatus,
                entryTime = Timestamp(entryDate),
                modifiedTime = Timestamp.now(),
                exitTime = finalExitDate?.let { Timestamp(it) },
                checklist = finalChecklist.map { it.toMap() },
                tags = selectedTags.toList(),
                generalNotes = generalNotes.trim(),
                photos = photosList.toList(),
                voiceNotes = voiceNotesList.toList(),
                isCompleted = finalIsCompleted,
                technicianName = existingRecord?.technicianName ?: currentTechnician.name,
                technicianId = existingRecord?.technicianId ?: currentTechnician.id,
                userId = existingRecord?.userId ?: ""
            )
            onSaveRecord(record)
            onDismiss()
        }
    }

    // Camera Launcher
    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicturePreview()
    ) { bitmap: Bitmap? ->
        if (bitmap != null) {
            val base64 = PhotoUtils.bitmapToBase64(bitmap)
            photosList.add(base64)
        }
    }

    // Gallery Picker Launcher
    val galleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            val base64 = PhotoUtils.uriToBase64(context, uri)
            if (base64 != null) {
                photosList.add(base64)
            }
        }
    }

    if (showDeleteConfirm && existingRecord != null) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("تأكيد حذف الفحص", fontWeight = FontWeight.Bold) },
            text = { Text("هل أنت متأكد من حذف سجل فحص البوردة '${existingRecord.boardSerial}'؟") },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteConfirm = false
                        onDeleteRecord?.invoke(existingRecord.id)
                        onDismiss()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = StatusRework)
                ) {
                    Text("نعم، احذف الفحص", color = Color.White)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) {
                    Text("إلغاء")
                }
            }
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (existingRecord == null) "إضافة فحص بوردة جديدة" else "بيانات فحص '${existingRecord.boardSerial}'",
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                        color = DeepGreenPrimary
                    )

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (isRepairedOrPassed) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                    ) {
                        Text(
                            text = if (isRepairedOrPassed) "تم الإصلاح ✓" else "قيد الإصلاح ⚠️",
                            color = if (isRepairedOrPassed) StatusSuccess else Color(0xFFB45309),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.height(4.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "القسم: ${product.name} | الفني: ${existingRecord?.technicianName ?: currentTechnician.name}",
                        fontSize = 11.sp,
                        color = Color.DarkGray
                    )
                    if (isEngineer) {
                        Text(
                            text = "👑 مهندس مشرف",
                            fontSize = 10.sp,
                            color = DeepGreenPrimary,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Restricted Access Notice if another technician is viewing
                if (!canEdit) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
                        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFFCA5A5))
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Default.Lock,
                                contentDescription = null,
                                tint = Color(0xFFDC2626),
                                modifier = Modifier.size(24.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = "🔒 صلاحية مقيدة (عرض فقط)",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    color = Color(0xFF991B1B)
                                )
                                Text(
                                    text = "هذه البوردة تابعة للفني (${existingRecord?.technicianName}). مسموح بالتعديل أو الإصلاح لصاحب البوردة فقط أو المهندس المشرف.",
                                    fontSize = 11.sp,
                                    color = Color(0xFFB91C1C)
                                )
                            }
                        }
                    }
                }

                // Serial Number
                OutlinedTextField(
                    value = boardSerial,
                    onValueChange = { if (canEdit) boardSerial = it },
                    readOnly = !canEdit,
                    label = { Text("رقم سيريال / باركود البوردة *") },
                    placeholder = { Text("مثال: SN-2026-0142") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("board_serial_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = DeepGreenPrimary,
                        focusedLabelColor = DeepGreenPrimary
                    )
                )

                // Project Name: Free-form input allowing typing any project name + suggestions
                Column {
                    OutlinedTextField(
                        value = projectNameInput,
                        onValueChange = { if (canEdit) projectNameInput = it },
                        readOnly = !canEdit,
                        label = { Text("اسم المشروع (Projects) 📁") },
                        placeholder = { Text("اكتب اسم المشروع بحرية (مثال: مشروع العدادات)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = DeepGreenPrimary,
                            focusedLabelColor = DeepGreenPrimary
                        )
                    )

                    // Quick suggestion chips if any projects exist in database
                    if (projects.isNotEmpty() && canEdit) {
                        Spacer(modifier = Modifier.height(6.dp))
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            items(projects) { proj ->
                                val isSelected = projectNameInput.trim() == proj.name.trim()
                                FilterChip(
                                    selected = isSelected,
                                    onClick = { projectNameInput = proj.name },
                                    label = { Text(proj.name, fontSize = 11.sp) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = SecondaryYellowContainer,
                                        selectedLabelColor = Color(0xFF78350F)
                                    )
                                )
                            }
                        }
                    }
                }

                // Three Timestamps: Entry, Modified, Exit
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFFF1F5F9))
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text(
                            text = "⏱️ دورة حياة البوردة وتتبع التواريخ:",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            color = DeepGreenPrimary
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column {
                                Text("دخول البوردة:", fontSize = 10.sp, color = Color.Gray)
                                Text(dateFormat.format(entryDate), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                            Column {
                                Text("آخر تعديل:", fontSize = 10.sp, color = Color.Gray)
                                Text(dateFormat.format(modifiedDate), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = WarmYellowSecondary)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text("خروج البوردة:", fontSize = 10.sp, color = Color.Gray)
                                if (exitDate != null) {
                                    Text(dateFormat.format(exitDate!!), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = StatusSuccess)
                                } else {
                                    Text(
                                        text = if (canEdit) "+ تعيين خروج" else "لم تنتهِ بعد",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (canEdit) DeepGreenPrimary else Color.Gray,
                                        modifier = if (canEdit) Modifier.clickable { exitDate = Date() } else Modifier
                                    )
                                }
                            }
                        }
                    }
                }

                // Stages Checklist (SMT, Through-Hole, Function) with Note & "تم التعديل ✔" button
                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "مراحل الفحص (SMT, Through-Hole, Function):",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = DeepGreenPrimary
                        )
                        if (canEdit && !isRepairedOrPassed) {
                            Text(
                                text = "اضغط 'تم التعديل' لكل ملاحظة",
                                fontSize = 10.sp,
                                color = Color(0xFFB45309),
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(6.dp))

                    checklistItems.forEachIndexed { index, item ->
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            shape = RoundedCornerShape(10.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (item.isDone) Color(0xFFF0FDF4) else Color(0xFFF8FAFC)
                            ),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp,
                                if (item.isDone) Color(0xFF86EFAC) else Color(0xFFCBD5E1)
                            )
                        ) {
                            Column(modifier = Modifier.padding(10.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Checkbox(
                                            checked = item.isDone,
                                            onCheckedChange = { checked ->
                                                if (canEdit) {
                                                    checklistItems[index] = item.copy(isDone = checked)
                                                }
                                            },
                                            enabled = canEdit,
                                            colors = CheckboxDefaults.colors(checkedColor = DeepGreenPrimary)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = item.stepName,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.sp,
                                            color = if (item.isDone) StatusSuccess else Color.Black
                                        )
                                    }

                                    // "تم التعديل ✔" toggle button
                                    Surface(
                                        onClick = {
                                            if (canEdit) {
                                                checklistItems[index] = item.copy(isModifiedConfirmed = !item.isModifiedConfirmed)
                                            }
                                        },
                                        shape = RoundedCornerShape(20.dp),
                                        color = if (item.isModifiedConfirmed) Color(0xFFDCFCE7) else Color(0xFFFEF3C7),
                                        border = androidx.compose.foundation.BorderStroke(
                                            1.dp,
                                            if (item.isModifiedConfirmed) StatusSuccess else Color(0xFFF59E0B)
                                        )
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (item.isModifiedConfirmed) Icons.Default.CheckCircle else Icons.Default.WarningAmber,
                                                contentDescription = null,
                                                tint = if (item.isModifiedConfirmed) StatusSuccess else Color(0xFFB45309),
                                                modifier = Modifier.size(14.dp)
                                            )
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text(
                                                text = if (item.isModifiedConfirmed) "تم التعديل ✔" else "تأكيد التعديل",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (item.isModifiedConfirmed) StatusSuccess else Color(0xFFB45309)
                                            )
                                        }
                                    }
                                }

                                OutlinedTextField(
                                    value = item.notes,
                                    onValueChange = { newNotes ->
                                        if (canEdit) {
                                            checklistItems[index] = item.copy(notes = newNotes, isModifiedConfirmed = false)
                                        }
                                    },
                                    readOnly = !canEdit,
                                    placeholder = { Text("ملاحظات المرحلة (لحام بارد، مسار مقطوع، تغيير آي سي...)") },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 4.dp, vertical = 2.dp),
                                    textStyle = androidx.compose.ui.text.TextStyle(fontSize = 12.sp)
                                )
                            }
                        }
                    }
                }

                // Tags
                Column {
                    Text(
                        text = "وسوم الأعطال والإصلاحات:",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        color = DeepGreenPrimary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        (defaultTags + selectedTags).distinct().forEach { tag ->
                            val isSelected = selectedTags.contains(tag)
                            FilterChip(
                                selected = isSelected,
                                onClick = {
                                    if (canEdit) {
                                        if (isSelected) selectedTags.remove(tag) else selectedTags.add(tag)
                                    }
                                },
                                label = { Text(tag, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = SecondaryYellowContainer,
                                    selectedLabelColor = Color(0xFF78350F)
                                )
                            )
                        }
                    }
                }

                // General Notes
                OutlinedTextField(
                    value = generalNotes,
                    onValueChange = { if (canEdit) generalNotes = it },
                    readOnly = !canEdit,
                    label = { Text("ملاحظات الفحص العامة") },
                    placeholder = { Text("تفاصيل المشكلة والخطوات المنفذة...") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 2
                )

                // Voice Notes Widget
                if (canEdit || voiceNotesList.isNotEmpty()) {
                    VoiceNoteWidget(
                        voiceNotes = voiceNotesList.toList(),
                        onAddVoiceNote = { if (canEdit) voiceNotesList.add(it) },
                        onDeleteVoiceNote = { if (canEdit) voiceNotesList.removeAt(it) }
                    )
                }

                // Photos Section
                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "توثيق بالصور (${photosList.size}):",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            color = DeepGreenPrimary
                        )
                        if (canEdit) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                OutlinedButton(
                                    onClick = { cameraLauncher.launch(null) },
                                    shape = RoundedCornerShape(8.dp),
                                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                                ) {
                                    Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("كاميرا", fontSize = 11.sp)
                                }
                                OutlinedButton(
                                    onClick = {
                                        galleryLauncher.launch(
                                            androidx.activity.result.PickVisualMediaRequest(
                                                ActivityResultContracts.PickVisualMedia.ImageOnly
                                            )
                                        )
                                    },
                                    shape = RoundedCornerShape(8.dp),
                                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                                ) {
                                    Icon(Icons.Default.PhotoLibrary, contentDescription = null, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("معرض", fontSize = 11.sp)
                                }
                            }
                        }
                    }

                    if (photosList.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            items(photosList) { photoBase64 ->
                                val bitmap = remember(photoBase64) { PhotoUtils.base64ToBitmap(photoBase64) }
                                if (bitmap != null) {
                                    Box(
                                        modifier = Modifier
                                            .size(70.dp)
                                            .clip(RoundedCornerShape(8.dp))
                                            .border(1.dp, Color(0xFFCBD5E1), RoundedCornerShape(8.dp))
                                            .clickable { viewingPhoto = photoBase64 }
                                    ) {
                                        Image(
                                            bitmap = bitmap.asImageBitmap(),
                                            contentDescription = "صورة",
                                            modifier = Modifier.fillMaxSize(),
                                            contentScale = ContentScale.Crop
                                        )
                                        if (canEdit) {
                                            IconButton(
                                                onClick = { photosList.remove(photoBase64) },
                                                modifier = Modifier
                                                    .align(Alignment.TopEnd)
                                                    .size(22.dp)
                                                    .background(Color.Black.copy(alpha = 0.6f), CircleShape)
                                            ) {
                                                Icon(imageVector = Icons.Default.Close, contentDescription = "حذف", tint = Color.White, modifier = Modifier.size(12.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // ==========================================
                // REPAIR & PASS BUTTON: Direct Transition
                // Removes board from "قيد الإصلاح" to "تم الإصلاح"
                // ==========================================
                if (canEdit) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = if (isRepairedOrPassed) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                        ),
                        border = androidx.compose.foundation.BorderStroke(
                            1.dp,
                            if (isRepairedOrPassed) StatusSuccess else Color(0xFFF59E0B)
                        )
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Checkbox(
                                    checked = isCompleted,
                                    onCheckedChange = { checked ->
                                        isCompleted = checked
                                        if (checked && exitDate == null) exitDate = Date()
                                    },
                                    colors = CheckboxDefaults.colors(checkedColor = DeepGreenPrimary)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Column {
                                    Text(
                                        text = if (isCompleted) "تم اكتمال الفحص والإصلاح بنجاح ✓" else "البوردة قيد الإصلاح والتعديل ⚠️",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                        color = if (isCompleted) StatusSuccess else Color(0xFF78350F)
                                    )
                                    Text(
                                        text = if (isCompleted) "خرجت من قيد الإصلاح وأصبحت [تم الإصلاح / تم الفحص]" else "ستظل في قائمة [قيد الإصلاح] حتى يتم اعتمادها",
                                        fontSize = 11.sp,
                                        color = Color.DarkGray
                                    )
                                }
                            }

                            // Big Direct Button: "تم الإصلاح واكتمال الفحص بنجاح"
                            if (!isCompleted) {
                                Spacer(modifier = Modifier.height(8.dp))
                                Button(
                                    onClick = { saveCurrentState(true) },
                                    colors = ButtonDefaults.buttonColors(containerColor = StatusSuccess),
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color.White)
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = "تأكيد: تم الإصلاح واكتمال الفحص بنجاح",
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        fontSize = 13.sp
                                    )
                                }
                            }
                        }
                    }
                }

                // Delete Button for Engineer or Board Owner
                if (existingRecord != null && onDeleteRecord != null && canEdit) {
                    OutlinedButton(
                        onClick = { showDeleteConfirm = true },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = StatusRework)
                    ) {
                        Icon(imageVector = Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("حذف هذا السجل نهائياً")
                    }
                }
            }
        },
        confirmButton = {
            if (canEdit) {
                Button(
                    onClick = { saveCurrentState(false) },
                    modifier = Modifier.testTag("save_record_button"),
                    colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                    enabled = boardSerial.isNotBlank()
                ) {
                    Text("حفظ التعديلات", color = Color.White, fontWeight = FontWeight.Bold)
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(if (canEdit) "إلغاء" else "إغلاق")
            }
        }
    )

    if (viewingPhoto != null) {
        PhotoViewerDialog(photoBase64 = viewingPhoto!!, onDismiss = { viewingPhoto = null })
    }
}
