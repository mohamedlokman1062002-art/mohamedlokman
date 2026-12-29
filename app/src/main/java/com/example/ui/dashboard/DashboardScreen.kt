package com.example.ui.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Engineering
import androidx.compose.material.icons.filled.FileDownload
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.TrendingUp
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.BoardRecord
import com.example.data.model.Product
import com.example.data.model.ShippedProduct
import com.example.data.model.Technician
import com.example.ui.common.CsvExporter
import com.example.ui.theme.AccentGold
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.StatusRework
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.WarmYellowSecondary
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DashboardScreen(
    products: List<Product>,
    records: List<BoardRecord>,
    shippedList: List<ShippedProduct>,
    technicians: List<Technician>,
    onBack: () -> Unit,
    onAddTechnician: (name: String, role: String, pin: String) -> Unit,
    onUpdateTechnician: (Technician) -> Unit,
    onDeleteTechnician: (String) -> Unit,
    onClearAllRecords: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var showTechDialog by remember { mutableStateOf(false) }
    var showClearConfirmDialog by remember { mutableStateOf(false) }
    var editingTech by remember { mutableStateOf<Technician?>(null) }
    var boardSearchQuery by remember { mutableStateOf("") }

    val filteredRecords = remember(records, boardSearchQuery) {
        val q = boardSearchQuery.trim()
        val deduped = records
            .sortedByDescending { it.modifiedTime ?: it.updatedAt ?: it.createdAt }
            .distinctBy { it.boardSerial.trim().lowercase().ifBlank { it.id } }
        if (q.isBlank()) deduped
        else deduped.filter {
            it.productName.contains(q, ignoreCase = true) ||
                it.boardSerial.contains(q, ignoreCase = true) ||
                it.technicianName.contains(q, ignoreCase = true) ||
                it.projectName.contains(q, ignoreCase = true)
        }
    }

    // Today's records
    val todayCal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
    }
    val startOfToday = todayCal.time

    val todayRecords = records.filter { record ->
        val recordDate = record.createdAt?.toDate() ?: record.entryTime?.toDate()
        recordDate != null && recordDate.after(startOfToday)
    }

    val totalCount = records.size
    val completedCount = records.count { it.isCompleted }
    val reworkCount = totalCount - completedCount
    val completionRate = if (totalCount > 0) (completedCount * 100) / totalCount else 0

    // Rework count per product
    val productReworkStats = products.map { prod ->
        val prodRecords = records.filter { it.productId == prod.id }
        val reworkForProd = prodRecords.count { !it.isCompleted || it.tags.isNotEmpty() }
        prod to reworkForProd
    }.filter { it.second > 0 }.sortedByDescending { it.second }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFFF8FAF8))
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Header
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
                            modifier = Modifier.testTag("back_button_dashboard")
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
                                text = "لوحة المتابعة والتقارير الشاملة",
                                fontWeight = FontWeight.Black,
                                fontSize = 17.sp,
                                color = DeepGreenPrimary
                            )
                            Text(
                                text = "البحث السريع بالبوردة، مؤشرات الأداء، وتصدير التقارير",
                                fontSize = 11.sp,
                                color = Color.Gray
                            )
                        }
                    }

                    Button(
                        onClick = { CsvExporter.exportRecordsToCsv(context, records, "All_Products") },
                        colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.testTag("export_all_csv_button")
                    ) {
                        Icon(imageVector = Icons.Default.FileDownload, contentDescription = null, tint = AccentGold, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Excel/CSV", fontSize = 12.sp, color = Color.White)
                    }
                }
            }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                // Quick Board Name / Serial Search Bar
                item {
                    OutlinedTextField(
                        value = boardSearchQuery,
                        onValueChange = { boardSearchQuery = it },
                        placeholder = { Text("🔍 ابحث باسم البوردة أو رقم السيريال...") },
                        leadingIcon = {
                            Icon(imageVector = Icons.Default.Search, contentDescription = "بحث", tint = DeepGreenPrimary)
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("dashboard_board_search"),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = DeepGreenPrimary,
                            unfocusedBorderColor = Color(0xFFD1D5DB),
                            focusedContainerColor = Color.White,
                            unfocusedContainerColor = Color.White
                        )
                    )
                }

                if (boardSearchQuery.isNotBlank() || filteredRecords.isNotEmpty()) {
                    item {
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            elevation = CardDefaults.cardElevation(2.dp)
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(
                                    text = "سجلات البوردات الموحدة (${filteredRecords.size})",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = DeepGreenPrimary
                                )
                                if (filteredRecords.isEmpty()) {
                                    Text(
                                        text = "لا توجد بوردات مطابقة للبحث.",
                                        fontSize = 12.sp,
                                        color = Color.Gray
                                    )
                                } else {
                                    val df = remember { SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()) }
                                    filteredRecords.take(if (boardSearchQuery.isNotBlank()) 25 else 5).forEach { rec ->
                                        val timeTxt = (rec.modifiedTime ?: rec.updatedAt ?: rec.createdAt)?.toDate()?.let { df.format(it) } ?: "-"
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = Color(0xFFF8FAFC),
                                            border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFE2E8F0)),
                                            modifier = Modifier.fillMaxWidth()
                                        ) {
                                            Column(modifier = Modifier.padding(10.dp)) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = "${rec.productName.ifBlank { "PCB" }} • #${rec.boardSerial}",
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 13.sp,
                                                        color = Color(0xFF0F172A)
                                                    )
                                                    Surface(
                                                        shape = RoundedCornerShape(6.dp),
                                                        color = if (rec.isCompleted) Color(0xFFDCFCE7) else Color(0xFFFEE2E2)
                                                    ) {
                                                        Text(
                                                            text = rec.inspectionStatus.ifBlank { if (rec.isCompleted) "تم الفحص" else "قيد الإصلاح" },
                                                            color = if (rec.isCompleted) StatusSuccess else StatusRework,
                                                            fontSize = 10.sp,
                                                            fontWeight = FontWeight.Bold,
                                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                                        )
                                                    }
                                                }
                                                Text(
                                                    text = "الفني: ${rec.technicianName} • آخر تحديث: $timeTxt",
                                                    fontSize = 11.sp,
                                                    color = Color.Gray
                                                )
                                                if (rec.generalNotes.isNotBlank()) {
                                                    Text(
                                                        text = rec.generalNotes,
                                                        fontSize = 11.sp,
                                                        color = Color(0xFF334155),
                                                        maxLines = 3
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

                // KPIs Cards Grid
                item {
                    Column {
                        Text(
                            text = "مؤشرات الأداء اليومية والعامة",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            color = Color(0xFF1E293B)
                        )
                        Spacer(modifier = Modifier.height(10.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Card(
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = Color.White),
                                elevation = CardDefaults.cardElevation(2.dp)
                            ) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    Text("فحوصات اليوم", fontSize = 12.sp, color = Color.Gray)
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text("${todayRecords.size}", fontSize = 24.sp, fontWeight = FontWeight.Black, color = DeepGreenPrimary)
                                    Text("${todayRecords.count { it.isCompleted }} مكتملة اليوم", fontSize = 11.sp, color = StatusSuccess)
                                }
                            }

                            Card(
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = Color.White),
                                elevation = CardDefaults.cardElevation(2.dp)
                            ) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    Text("نسبة الإنجاز الإجمالية", fontSize = 12.sp, color = Color.Gray)
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text("$completionRate%", fontSize = 24.sp, fontWeight = FontWeight.Black, color = WarmYellowSecondary)
                                    LinearProgressIndicator(
                                        progress = { completionRate / 100f },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(6.dp)
                                            .clip(CircleShape),
                                        color = DeepGreenPrimary,
                                        trackColor = Color(0xFFE2E8F0)
                                    )
                                }
                            }
                        }
                    }
                }

                // Rework breakdown per product
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = Color.White),
                        elevation = CardDefaults.cardElevation(2.dp)
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "إحصائية الإصلاح وإعادة اللحام لكل منتج",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    color = DeepGreenPrimary
                                )
                                Icon(imageVector = Icons.Default.TrendingUp, contentDescription = null, tint = StatusRework)
                            }

                            Spacer(modifier = Modifier.height(12.dp))

                            if (productReworkStats.isEmpty()) {
                                Text(
                                    text = "لا توجد بوردات تحتاج لإعادة لحام أو إصلاح حالياً (جودة ممتازة ✅)",
                                    fontSize = 13.sp,
                                    color = StatusSuccess
                                )
                            } else {
                                productReworkStats.take(6).forEach { (prod, count) ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 4.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(text = prod.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Surface(
                                            shape = RoundedCornerShape(6.dp),
                                            color = Color(0xFFFEE2E2)
                                        ) {
                                            Text(
                                                text = "$count بوردة تحتاج مراجعة",
                                                color = StatusRework,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Technicians Management Section
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = "إدارة حسابات الفنيين (${technicians.size})",
                                fontWeight = FontWeight.Bold,
                                fontSize = 16.sp,
                                color = DeepGreenPrimary
                            )
                            Text(
                                text = "يمكنك إضافة وتعديل وحذف حسابات الفنيين",
                                fontSize = 12.sp,
                                color = Color.Gray
                            )
                        }

                        Button(
                            onClick = { showTechDialog = true },
                            colors = ButtonDefaults.buttonColors(containerColor = WarmYellowSecondary),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.testTag("add_tech_button")
                        ) {
                            Icon(imageVector = Icons.Default.Add, contentDescription = null, tint = DeepGreenPrimary, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("إضافة فني", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = DeepGreenPrimary)
                        }
                    }
                }

                // Technicians List
                items(technicians, key = { it.id }) { tech ->
                    val isEngineer = tech.role == "qc_engineer"
                    val techRecordCount = records.count { it.technicianName == tech.name }

                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("tech_card_${tech.id}"),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(containerColor = Color.White),
                        elevation = CardDefaults.cardElevation(2.dp)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    modifier = Modifier
                                        .size(40.dp)
                                        .clip(CircleShape)
                                        .background(if (isEngineer) DeepGreenPrimary else Color(0xFFF1F5F9)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = if (isEngineer) Icons.Default.Engineering else Icons.Default.Person,
                                        contentDescription = null,
                                        tint = if (isEngineer) AccentGold else Color.DarkGray,
                                        modifier = Modifier.size(22.dp)
                                    )
                                }

                                Spacer(modifier = Modifier.width(12.dp))

                                Column {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(text = tech.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        if (!tech.active) {
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Surface(
                                                shape = RoundedCornerShape(4.dp),
                                                color = Color(0xFFFEE2E2)
                                            ) {
                                                Text("معطل", fontSize = 9.sp, color = StatusRework, modifier = Modifier.padding(horizontal = 4.dp))
                                            }
                                        }
                                    }
                                    Text(
                                        text = "${if (isEngineer) "مسؤول مراقبة الجودة" else "فني جودة"} | رمز PIN: ${tech.pin} | أنجز $techRecordCount فحص",
                                        fontSize = 11.sp,
                                        color = Color.Gray
                                    )
                                }
                            }

                            IconButton(
                                onClick = { editingTech = tech },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(imageVector = Icons.Default.Edit, contentDescription = "تعديل", tint = DeepGreenPrimary, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
                // Clean Slate Action Card
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
                        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFFECACA))
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "تصفير بيانات التجربة والصيانة",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = Color(0xFF991B1B)
                                )
                                Text(
                                    text = "حذف جميع البوردات وسجلات الصيانة التجريبية لبدء العمل بسجل نظيف.",
                                    fontSize = 11.sp,
                                    color = Color(0xFF7F1D1D)
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            OutlinedButton(
                                onClick = { showClearConfirmDialog = true },
                                border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFDC2626)),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.testTag("clear_all_test_records_button")
                            ) {
                                Icon(
                                    imageVector = Icons.Default.DeleteSweep,
                                    contentDescription = null,
                                    tint = Color(0xFFDC2626),
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("مسح السجلات", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFFDC2626))
                            }
                        }
                    }
                }
            }
        }
    }

    if (showClearConfirmDialog) {
        AlertDialog(
            onDismissRequest = { showClearConfirmDialog = false },
            title = { Text("تأكيد مسح سجلات التجربة", fontWeight = FontWeight.Bold) },
            text = { Text("هل تريد حذف جميع أرقام البوردات وسجلات الصيانة والمشاريع التجريبية المحفوظة للبدء من الصفر؟ (سيتم الاحتفاظ بحسابات الفنيين وموديلات البوردات).") },
            confirmButton = {
                Button(
                    onClick = {
                        showClearConfirmDialog = false
                        onClearAllRecords()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626))
                ) {
                    Text("نعم، مسح الكل", color = Color.White, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showClearConfirmDialog = false }) {
                    Text("إلغاء")
                }
            }
        )
    }

    if (showTechDialog) {
        TechnicianManagementDialog(
            techToEdit = null,
            onDismiss = { showTechDialog = false },
            onSaveTech = { name, role, pin, _ ->
                onAddTechnician(name, role, pin)
            }
        )
    }

    if (editingTech != null) {
        TechnicianManagementDialog(
            techToEdit = editingTech,
            onDismiss = { editingTech = null },
            onSaveTech = { name, role, pin, active ->
                editingTech?.let { t ->
                    onUpdateTechnician(t.copy(name = name, role = role, pin = pin, active = active))
                }
            },
            onDeleteTech = { techId ->
                onDeleteTechnician(techId)
            }
        )
    }
}
