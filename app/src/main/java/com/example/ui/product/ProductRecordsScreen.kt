package com.example.ui.product

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.FileDownload
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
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
import com.example.ui.common.CsvExporter
import com.example.ui.theme.AccentGold
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.StatusPending
import com.example.ui.theme.StatusRework
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.WarmYellowSecondary
import java.text.SimpleDateFormat
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProductRecordsScreen(
    product: Product,
    records: List<BoardRecord>,
    projects: List<Project> = emptyList(),
    currentTechnician: Technician,
    onBack: () -> Unit,
    onAddRecord: (BoardRecord) -> Unit,
    onUpdateRecord: (BoardRecord) -> Unit,
    onDeleteRecord: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val isEngineer = currentTechnician.role == "qc_engineer"
    val dateFormat = remember { SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()) }

    var searchQuery by remember { mutableStateOf("") }
    var selectedStatusFilter by remember { mutableStateOf("all") } // "all", "completed", "rework"
    var selectedTechFilter by remember { mutableStateOf("all") }

    var showAddDialog by remember { mutableStateOf(false) }
    var selectedRecordForEdit by remember { mutableStateOf<BoardRecord?>(null) }

    val distinctTechnicians = remember(records) {
        records.map { it.technicianName }.filter { it.isNotBlank() }.distinct()
    }

    val filteredRecords = remember(records, searchQuery, selectedStatusFilter, selectedTechFilter) {
        records.filter { record ->
            val matchesSearch = searchQuery.isBlank() ||
                    record.boardSerial.contains(searchQuery.trim(), ignoreCase = true) ||
                    record.generalNotes.contains(searchQuery.trim(), ignoreCase = true) ||
                    record.tags.any { it.contains(searchQuery.trim(), ignoreCase = true) }

            val matchesStatus = when (selectedStatusFilter) {
                "completed" -> record.isCompleted
                "rework" -> !record.isCompleted
                else -> true
            }

            val matchesTech = selectedTechFilter == "all" || record.technicianName == selectedTechFilter

            matchesSearch && matchesStatus && matchesTech
        }.sortedByDescending { it.createdAt ?: it.entryTime }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFFF8FAF8))
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Sub-header for Product
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = Color.White,
                tonalElevation = 2.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.testTag("back_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "رجوع",
                                tint = DeepGreenPrimary
                            )
                        }
                        Spacer(modifier = Modifier.width(6.dp))
                        Column {
                            Text(
                                text = product.name,
                                fontWeight = FontWeight.Black,
                                fontSize = 18.sp,
                                color = DeepGreenPrimary
                            )
                            Text(
                                text = "${records.size} فحص مسجل | ${records.count { it.isCompleted }} مكتمل",
                                fontSize = 11.sp,
                                color = Color.Gray
                            )
                        }
                    }

                    if (records.isNotEmpty()) {
                        IconButton(
                            onClick = {
                                CsvExporter.exportRecordsToCsv(context, records, product.name)
                            },
                            modifier = Modifier.testTag("export_csv_button")
                        ) {
                            Icon(
                                imageVector = Icons.Default.FileDownload,
                                contentDescription = "تصدير إلى Excel/CSV",
                                tint = DeepGreenPrimary
                            )
                        }
                    }
                }
            }

            // Search & Filter controls
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("بحث بالسيريال، الملاحظات، أو الوسم...") },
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
                        .testTag("search_records_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = DeepGreenPrimary,
                        unfocusedBorderColor = Color(0xFFD1D5DB),
                        focusedContainerColor = Color.White,
                        unfocusedContainerColor = Color.White
                    )
                )

                Spacer(modifier = Modifier.height(8.dp))

                // Status Filter Chips
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    item {
                        FilterChip(
                            selected = selectedStatusFilter == "all",
                            onClick = { selectedStatusFilter = "all" },
                            label = { Text("الكل (${records.size})") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = DeepGreenPrimary,
                                selectedLabelColor = Color.White
                            )
                        )
                    }
                    item {
                        val count = records.count { !it.isCompleted }
                        FilterChip(
                            selected = selectedStatusFilter == "rework",
                            onClick = { selectedStatusFilter = "rework" },
                            label = { Text("⚠️ قيد الإصلاح ($count)") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = Color(0xFFD97706),
                                selectedLabelColor = Color.White
                            )
                        )
                    }
                    item {
                        val count = records.count { it.isCompleted }
                        FilterChip(
                            selected = selectedStatusFilter == "completed",
                            onClick = { selectedStatusFilter = "completed" },
                            label = { Text("✅ تم الإصلاح ($count)") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = StatusSuccess,
                                selectedLabelColor = Color.White
                            )
                        )
                    }

                    // Technician filters if multiple exist
                    if (distinctTechnicians.size > 1) {
                        items(distinctTechnicians) { techName ->
                            FilterChip(
                                selected = selectedTechFilter == techName,
                                onClick = {
                                    selectedTechFilter = if (selectedTechFilter == techName) "all" else techName
                                },
                                label = { Text("الفني: $techName") },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = WarmYellowSecondary,
                                    selectedLabelColor = Color.Black
                                )
                            )
                        }
                    }
                }
            }

            // Records List
            if (filteredRecords.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            imageVector = Icons.Default.WarningAmber,
                            contentDescription = null,
                            tint = Color.LightGray,
                            modifier = Modifier.size(64.dp)
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = "لا توجد سجلات فحص مطابقة",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Gray
                        )
                        Text(
                            text = "اضغط على زر 'إضافة فحص بوردة' بالأسفل لبدء تسجيل الفحص",
                            fontSize = 12.sp,
                            color = Color.Gray
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 88.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(filteredRecords, key = { it.id }) { record ->
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { selectedRecordForEdit = record }
                                .testTag("record_card_${record.id}"),
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                // Top row: Serial + Status Pill
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = record.boardSerial.ifBlank { "بدون سيريال" },
                                        fontWeight = FontWeight.Black,
                                        fontSize = 16.sp,
                                        color = Color(0xFF0F172A)
                                    )

                                    val isRepaired = record.isCompleted || record.inspectionStatus == "تم الفحص" || record.inspectionStatus == "تم الإصلاح"
                                    Surface(
                                        shape = RoundedCornerShape(20.dp),
                                        color = if (isRepaired) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (isRepaired) Icons.Default.CheckCircle else Icons.Default.WarningAmber,
                                                contentDescription = null,
                                                tint = if (isRepaired) StatusSuccess else Color(0xFFB45309),
                                                modifier = Modifier.size(14.dp)
                                            )
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text(
                                                text = if (isRepaired) "تم الإصلاح ✓" else "قيد الإصلاح ⚠️",
                                                color = if (isRepaired) StatusSuccess else Color(0xFFB45309),
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }
                                }

                                if (record.projectName.isNotBlank()) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = "📁 المشروع: ${record.projectName}",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = DeepGreenPrimary
                                    )
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                // Technician & Date
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            imageVector = Icons.Default.Person,
                                            contentDescription = null,
                                            tint = Color.Gray,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "الفني: ${record.technicianName}",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Color.DarkGray
                                        )
                                    }

                                    val dateStr = record.entryTime?.toDate()?.let { dateFormat.format(it) } ?: ""
                                    Text(
                                        text = dateStr,
                                        fontSize = 11.sp,
                                        color = Color.Gray
                                    )
                                }

                                // Checklist steps preview
                                if (record.checklist.isNotEmpty()) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        record.checklist.forEach { map ->
                                            val item = ChecklistItem.fromMap(map)
                                            Surface(
                                                shape = RoundedCornerShape(6.dp),
                                                color = if (item.isDone) Color(0xFFE8F5E9) else Color(0xFFF1F5F9)
                                            ) {
                                                Text(
                                                    text = "${item.stepName}: ${if (item.isDone) "✓" else "⏳"}",
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = if (item.isDone) StatusSuccess else Color.DarkGray,
                                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                                )
                                            }
                                        }
                                    }
                                }

                                // Tags
                                if (record.tags.isNotEmpty()) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        record.tags.forEach { tag ->
                                            Surface(
                                                shape = RoundedCornerShape(4.dp),
                                                color = SecondaryYellowContainer
                                            ) {
                                                Text(
                                                    text = "#$tag",
                                                    fontSize = 10.sp,
                                                    color = Color(0xFF78350F),
                                                    fontWeight = FontWeight.Bold,
                                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                                )
                                            }
                                        }
                                    }
                                }

                                // Notes & Photos summary
                                if (record.generalNotes.isNotBlank() || record.photos.isNotEmpty()) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (record.generalNotes.isNotBlank()) {
                                            Text(
                                                text = record.generalNotes,
                                                fontSize = 11.sp,
                                                color = Color.Gray,
                                                maxLines = 1,
                                                modifier = Modifier.weight(1f)
                                            )
                                        }
                                        if (record.photos.isNotEmpty()) {
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Icon(
                                                    imageVector = Icons.Default.Image,
                                                    contentDescription = null,
                                                    tint = DeepGreenPrimary,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                                Spacer(modifier = Modifier.width(3.dp))
                                                Text(
                                                    text = "${record.photos.size} صور",
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = DeepGreenPrimary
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
        }

        // Add Record FAB
        ExtendedFloatingActionButton(
            onClick = { showAddDialog = true },
            icon = {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = "إضافة فحص بوردة",
                    tint = DeepGreenPrimary
                )
            },
            text = {
                Text(
                    text = "إضافة فحص بوردة",
                    fontWeight = FontWeight.Bold,
                    color = DeepGreenPrimary
                )
            },
            containerColor = WarmYellowSecondary,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp)
                .testTag("add_record_fab")
        )
    }

    if (showAddDialog) {
        RecordDetailDialog(
            product = product,
            existingRecord = null,
            projects = projects,
            currentTechnician = currentTechnician,
            onDismiss = { showAddDialog = false },
            onSaveRecord = { record ->
                onAddRecord(record)
            }
        )
    }

    if (selectedRecordForEdit != null) {
        RecordDetailDialog(
            product = product,
            existingRecord = selectedRecordForEdit,
            projects = projects,
            currentTechnician = currentTechnician,
            onDismiss = { selectedRecordForEdit = null },
            onSaveRecord = { record ->
                onUpdateRecord(record)
            },
            onDeleteRecord = { recordId ->
                onDeleteRecord(recordId)
            }
        )
    }
}
