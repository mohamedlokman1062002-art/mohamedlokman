package com.example.ui.daily_log

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.EventNote
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.DailyWorkLog
import com.example.data.model.Technician
import com.example.ui.theme.AccentGold
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.StatusRework
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StatusWarning
import com.example.ui.theme.WarmYellowSecondary
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun DailyWorkLogScreen(
    workLogs: List<DailyWorkLog>,
    currentTechnician: Technician,
    onBack: () -> Unit,
    onAddDailyNote: ((title: String, note: String, boardSerial: String, productName: String) -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    val timeFormat = remember { SimpleDateFormat("hh:mm a", Locale.getDefault()) }
    val fullDateFormat = remember { SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()) }
    val todayKey = remember { SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(Date()) }

    var searchQuery by remember { mutableStateOf("") }
    var selectedCategoryFilter by remember { mutableStateOf("all") } // "today", "notes_only", "all"
    var selectedTechFilter by remember { mutableStateOf("all") }
    var showAddNoteDialog by remember { mutableStateOf(false) }

    // Consolidate any legacy duplicate logs sharing the same boardSerial into one entry per board
    val consolidatedLogs = remember(workLogs) {
        val grouped = linkedMapOf<String, DailyWorkLog>()
        workLogs.forEach { log ->
            val sn = log.boardSerial.trim()
            if (sn.isBlank() || sn == "-") {
                grouped[log.id.ifBlank { "note_${grouped.size}" }] = log
            } else {
                val key = sn.lowercase()
                val existing = grouped[key]
                if (existing == null) {
                    grouped[key] = log
                } else {
                    val combinedDetails = listOf(existing.details, log.details)
                        .flatMap { it.lines() }
                        .map { it.trim() }
                        .filter { it.isNotBlank() }
                        .distinct()
                        .joinToString("\n")
                    grouped[key] = existing.copy(
                        details = combinedDetails,
                        productName = existing.productName.takeIf { it.isNotBlank() && it != "-" } ?: log.productName
                    )
                }
            }
        }
        grouped.values.toList()
    }

    val distinctTechs = remember(consolidatedLogs) {
        consolidatedLogs.map { it.technicianName }.filter { it.isNotBlank() }.distinct()
    }

    val filteredLogs = remember(consolidatedLogs, searchQuery, selectedCategoryFilter, selectedTechFilter) {
        consolidatedLogs.filter { log ->
            val matchesCategory = when (selectedCategoryFilter) {
                "today" -> log.dateKey == todayKey || log.dateKey.isBlank()
                "notes_only" -> log.actionType.contains("ملاحظة")
                else -> true
            }

            val matchesTech = selectedTechFilter == "all" || log.technicianName == selectedTechFilter

            val matchesSearch = searchQuery.isBlank() ||
                    log.boardSerial.contains(searchQuery.trim(), ignoreCase = true) ||
                    log.productName.contains(searchQuery.trim(), ignoreCase = true) ||
                    log.projectName.contains(searchQuery.trim(), ignoreCase = true) ||
                    log.details.contains(searchQuery.trim(), ignoreCase = true) ||
                    log.technicianName.contains(searchQuery.trim(), ignoreCase = true) ||
                    log.actionType.contains(searchQuery.trim(), ignoreCase = true)

            matchesCategory && matchesTech && matchesSearch
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFFF8FAF8))
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Header
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = DeepGreenPrimary,
                tonalElevation = 4.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.testTag("back_button_daily_log")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "رجوع",
                                tint = Color.White
                            )
                        }
                        Spacer(modifier = Modifier.width(6.dp))
                        Column {
                            Text(
                                text = "السجل الموحد للبوردات والعمل اليومي",
                                fontWeight = FontWeight.Black,
                                fontSize = 16.sp,
                                color = Color.White
                            )
                            Text(
                                text = "تجميع كافة التعديلات والأعطال في سجل واحد لكل بوردة",
                                fontSize = 11.sp,
                                color = AccentGold
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.15f)
                    ) {
                        Text(
                            text = "${filteredLogs.size} سجل",
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                }
            }

            // Filters & Search
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("ابحث باسم البوردة، السيريال، الفني، أو الملاحظات...") },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Default.Search,
                            contentDescription = null,
                            tint = DeepGreenPrimary
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("search_daily_log_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = DeepGreenPrimary,
                        unfocusedBorderColor = Color(0xFFD1D5DB),
                        focusedContainerColor = Color.White,
                        unfocusedContainerColor = Color.White
                    )
                )

                Spacer(modifier = Modifier.height(8.dp))

                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    item {
                        FilterChip(
                            selected = selectedCategoryFilter == "all",
                            onClick = { selectedCategoryFilter = "all" },
                            label = { Text("كل السجلات (${consolidatedLogs.size})") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = DeepGreenPrimary,
                                selectedLabelColor = Color.White
                            )
                        )
                    }

                    item {
                        FilterChip(
                            selected = selectedCategoryFilter == "today",
                            onClick = { selectedCategoryFilter = "today" },
                            label = { Text("عمليات اليوم") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = DeepGreenPrimary,
                                selectedLabelColor = Color.White
                            )
                        )
                    }

                    item {
                        val notesCount = consolidatedLogs.count { it.actionType.contains("ملاحظة") }
                        FilterChip(
                            selected = selectedCategoryFilter == "notes_only",
                            onClick = { selectedCategoryFilter = "notes_only" },
                            label = { Text("📝 ملاحظات يومية ($notesCount)") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = WarmYellowSecondary,
                                selectedLabelColor = Color(0xFF78350F)
                            )
                        )
                    }

                    if (distinctTechs.isNotEmpty()) {
                        items(distinctTechs) { tech ->
                            FilterChip(
                                selected = selectedTechFilter == tech,
                                onClick = {
                                    selectedTechFilter = if (selectedTechFilter == tech) "all" else tech
                                },
                                label = { Text(tech) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = SecondaryYellowContainer,
                                    selectedLabelColor = Color(0xFF78350F)
                                )
                            )
                        }
                    }
                }
            }

            // Timeline List
            if (filteredLogs.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            imageVector = Icons.Default.EventNote,
                            contentDescription = null,
                            tint = Color.LightGray,
                            modifier = Modifier.size(64.dp)
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = "لا توجد ملاحظات أو حركات مسجلة",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            color = Color.Gray
                        )
                        Text(
                            text = "اضغط على زر '+ كتابة ملاحظة يومية' لإضافة أي ملحوظة للشيفت أو الفحص",
                            fontSize = 12.sp,
                            color = Color.Gray
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(filteredLogs, key = { it.id.ifBlank { it.timestamp?.toDate()?.time?.toString() ?: "" } }) { log ->
                        val isDailyNote = log.actionType.contains("ملاحظة")
                        val isPassOrComplete = log.actionType.contains("اكتمال") || log.actionType.contains("تأكيد")
                        val isRework = log.actionType.contains("تعديل") || log.actionType.contains("إصلاح")

                        val badgeColor = when {
                            isDailyNote -> Color(0xFFD97706)
                            isPassOrComplete -> StatusSuccess
                            isRework -> Color(0xFFEA580C)
                            else -> DeepGreenPrimary
                        }

                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (isDailyNote) Color(0xFFFFFBEB) else Color.White
                            ),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp,
                                if (isDailyNote) Color(0xFFFDE68A) else Color(0xFFE2E8F0)
                            ),
                            elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(20.dp),
                                        color = badgeColor.copy(alpha = 0.12f)
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        ) {
                                            Icon(
                                                imageVector = when {
                                                    isDailyNote -> Icons.Default.EventNote
                                                    isPassOrComplete -> Icons.Default.CheckCircle
                                                    isRework -> Icons.Default.Build
                                                    else -> Icons.Default.History
                                                },
                                                contentDescription = null,
                                                tint = badgeColor,
                                                modifier = Modifier.size(14.dp)
                                            )
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text(
                                                text = log.actionType,
                                                color = badgeColor,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }

                                    // Time
                                    val timeStr = log.timestamp?.toDate()?.let { timeFormat.format(it) } ?: "الآن"
                                    Text(
                                        text = timeStr,
                                        fontSize = 11.sp,
                                        color = Color.Gray,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                // Main Content / Details
                                Text(
                                    text = log.details,
                                    fontSize = 13.sp,
                                    fontWeight = if (isDailyNote) FontWeight.Bold else FontWeight.Normal,
                                    color = Color(0xFF1E293B)
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                // Footer: Technician, Serial, Product
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Box(
                                            modifier = Modifier
                                                .size(20.dp)
                                                .clip(CircleShape)
                                                .background(Color(0xFFE2E8F0)),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = Icons.Default.Person,
                                                contentDescription = null,
                                                tint = Color.DarkGray,
                                                modifier = Modifier.size(12.dp)
                                            )
                                        }
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = log.technicianName.ifBlank { "فني الجودة" },
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Color.DarkGray
                                        )
                                    }

                                    if (log.boardSerial != "-" && log.boardSerial.isNotBlank()) {
                                        Surface(
                                            shape = RoundedCornerShape(6.dp),
                                            color = Color(0xFFF1F5F9)
                                        ) {
                                            Text(
                                                text = "بوردة: ${log.boardSerial}",
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = DeepGreenPrimary,
                                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Add Daily Note Floating Action Button
        ExtendedFloatingActionButton(
            onClick = { showAddNoteDialog = true },
            icon = {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = "كتابة ملاحظة يومية",
                    tint = DeepGreenPrimary
                )
            },
            text = {
                Text(
                    text = "كتابة ملاحظة يومية",
                    fontWeight = FontWeight.Bold,
                    color = DeepGreenPrimary
                )
            },
            containerColor = WarmYellowSecondary,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp)
                .testTag("add_daily_note_fab")
        )
    }

    if (showAddNoteDialog && onAddDailyNote != null) {
        AddDailyNoteDialog(
            currentTechnicianName = currentTechnician.name,
            onDismiss = { showAddNoteDialog = false },
            onConfirm = { title, note, serial, model ->
                onAddDailyNote(title, note, serial, model)
                showAddNoteDialog = false
            }
        )
    }
}

@Composable
fun AddDailyNoteDialog(
    currentTechnicianName: String,
    onDismiss: () -> Unit,
    onConfirm: (title: String, note: String, boardSerial: String, productName: String) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var boardSerial by remember { mutableStateOf("") }
    var productName by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "تسجيل ملاحظة يومية جديدة 📝",
                fontWeight = FontWeight.Bold,
                color = DeepGreenPrimary
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "سيتم تسجيل الملاحظة باسم الفني: $currentTechnicianName ومشاركتها مع المهندس وفريق العمل لحظياً",
                    fontSize = 11.sp,
                    color = Color.Gray
                )

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("عنوان أو موضوع الملاحظة") },
                    placeholder = { Text("مثال: ملاحظة شيفت الصباح، مشكلة كومبوننت...") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("نص الملاحظة اليومية *") },
                    placeholder = { Text("اكتب تفاصيل الملاحظة بوضوح...") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 3
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = boardSerial,
                        onValueChange = { boardSerial = it },
                        label = { Text("سيريال البوردة (اختياري)") },
                        placeholder = { Text("SN-...") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )

                    OutlinedTextField(
                        value = productName,
                        onValueChange = { productName = it },
                        label = { Text("الموديل (اختياري)") },
                        placeholder = { Text("IMB, FCT...") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (note.isNotBlank()) {
                        onConfirm(title.trim(), note.trim(), boardSerial.trim(), productName.trim())
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                enabled = note.isNotBlank()
            ) {
                Text("حفظ ونشر الملاحظة", color = Color.White)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("إلغاء")
            }
        }
    )
}
