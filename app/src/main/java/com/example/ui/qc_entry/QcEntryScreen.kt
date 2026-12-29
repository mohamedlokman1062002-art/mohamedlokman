package com.example.ui.qc_entry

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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.HourglassEmpty
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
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

// Inspection status definitions
enum class InspectionStatus(
    val title: String,
    val description: String,
    val icon: ImageVector,
    val color: Color,
    val isCompleted: Boolean
) {
    PASS(
        title = "سليم / مطابق للمواصفات",
        description = "اجتاز جميع اختبارات الجودة بنجاح",
        icon = Icons.Default.CheckCircle,
        color = StatusSuccess,
        isCompleted = true
    ),
    RE_SOLDER(
        title = "يحتاج إعادة لحام (Re-solder)",
        description = "لحام بارد، نقاط غير مكتملة، أو جسور قصدير",
        icon = Icons.Default.WarningAmber,
        color = StatusWarning,
        isCompleted = false
    ),
    COMPONENT_REPLACEMENT(
        title = "تغيير كومبوننت (Component Replacement)",
        description = "مكون تالف، مقلوب، أو قيمة غير صحيحة",
        icon = Icons.Default.Build,
        color = Color(0xFFEA580C),
        isCompleted = false
    ),
    SHORT_CIRCUIT(
        title = "شورت / قفلة كهربائية (Short Circuit)",
        description = "تلامس بين المسارات أو كوبري غير مرغوب",
        icon = Icons.Default.FlashOn,
        color = StatusRework,
        isCompleted = false
    ),
    PENDING(
        title = "قيد الفحص والتعديل",
        description = "الفحص غير مكتمل بعد",
        icon = Icons.Default.HourglassEmpty,
        color = Color(0xFF64748B),
        isCompleted = false
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun QcEntryScreen(
    products: List<Product>,
    technicians: List<Technician>,
    projects: List<Project> = emptyList(),
    recentRecords: List<BoardRecord>,
    onBack: () -> Unit,
    onSaveRecord: (BoardRecord, isNextBoard: Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val dateFormat = remember { SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()) }

    // 1. Technician selection: default to primary technicians نعيمة، اشرقت، اسماء
    val defaultTechnicianNames = listOf("نعيمة (Naema)", "اشرقت (Ashraqat)", "اسماء (Asmaa)")
    var selectedTechName by remember {
        mutableStateOf(
            technicians.firstOrNull { it.role == "technician" }?.name ?: "نعيمة (Naema)"
        )
    }

    // 2. Project selection: allowing custom typing or selecting
    var customProjectName by remember { mutableStateOf("") }
    var selectedProject by remember { mutableStateOf(projects.firstOrNull()) }
    var expandedProjectDropdown by remember { mutableStateOf(false) }

    // 3. Product selection
    var selectedProduct by remember { mutableStateOf(products.firstOrNull()) }
    var expandedProductDropdown by remember { mutableStateOf(false) }

    // 4. Board Serial
    var boardSerial by remember { mutableStateOf("") }

    // 5. Inspection Status
    var selectedStatus by remember { mutableStateOf(InspectionStatus.PASS) }

    // 6. Checklist steps: SMT, Through-Hole, and Function (الفحص الوظيفي)
    val smtDone = remember { mutableStateOf(true) }
    val smtNotes = remember { mutableStateOf("") }
    val smtConfirmed = remember { mutableStateOf(false) }

    val thtDone = remember { mutableStateOf(true) }
    val thtNotes = remember { mutableStateOf("") }
    val thtConfirmed = remember { mutableStateOf(false) }

    val funcDone = remember { mutableStateOf(true) }
    val funcNotes = remember { mutableStateOf("") }
    val funcConfirmed = remember { mutableStateOf(false) }

    // 7. Notes, Photos, and Voice Notes
    var generalNotes by remember { mutableStateOf("") }
    val photosList = remember { mutableStateListOf<String>() }
    val voiceNotesList = remember { mutableStateListOf<String>() }
    var viewingPhoto by remember { mutableStateOf<String?>(null) }

    // Feedback message
    var lastSavedMessage by remember { mutableStateOf<String?>(null) }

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
                            modifier = Modifier.testTag("back_button_qc_entry")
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
                                text = "واجهة إدخال فحص الجودة",
                                fontWeight = FontWeight.Black,
                                fontSize = 18.sp,
                                color = Color.White
                            )
                            Text(
                                text = "تسجيل بيانات البوردات الإلكترونية والفحص الفني",
                                fontSize = 11.sp,
                                color = AccentGold
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White.copy(alpha = 0.15f)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Memory,
                                contentDescription = null,
                                tint = AccentGold,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = "ONESTECH QC",
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }

            // Scrollable Entry Form
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                // Success banner if a record was just saved
                if (lastSavedMessage != null) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFFDCFCE7)),
                        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF86EFAC))
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = StatusSuccess,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = lastSavedMessage ?: "",
                                color = Color(0xFF166534),
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp
                            )
                        }
                    }
                }

                // ==============================
                // 1. اختيار اسم الفني (Technician)
                // ==============================
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(DeepGreenPrimary),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Person,
                                    contentDescription = null,
                                    tint = AccentGold,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = "1. اختيار اسم الفني القائم بالفحص *",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    color = DeepGreenPrimary
                                )
                                Text(
                                    text = "حدد اسم الفنية لتسجيل البوردة تحت مسؤوليتها",
                                    fontSize = 11.sp,
                                    color = Color.Gray
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))

                        // Quick Select Chips for نعيمة، اشرقت، اسماء
                        val targetTechs = listOf("نعيمة (Naema)", "اشرقت (Ashraqat)", "اسماء (Asmaa)")
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            targetTechs.forEach { techLabel ->
                                val isSelected = selectedTechName.contains(techLabel.substringBefore(" "))
                                val shortName = techLabel.substringBefore(" ")

                                Surface(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(12.dp))
                                        .border(
                                            width = if (isSelected) 2.dp else 1.dp,
                                            color = if (isSelected) DeepGreenPrimary else Color(0xFFE2E8F0),
                                            shape = RoundedCornerShape(12.dp)
                                        )
                                        .clickable { selectedTechName = techLabel }
                                        .testTag("tech_chip_${shortName}"),
                                    color = if (isSelected) SecondaryYellowContainer else Color(0xFFF8FAF8)
                                ) {
                                    Column(
                                        modifier = Modifier.padding(vertical = 12.dp, horizontal = 6.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally
                                    ) {
                                        Text(
                                            text = shortName,
                                            fontWeight = FontWeight.Black,
                                            fontSize = 16.sp,
                                            color = if (isSelected) Color(0xFF78350F) else Color(0xFF1E293B)
                                        )
                                        Spacer(modifier = Modifier.height(2.dp))
                                        Text(
                                            text = techLabel.substringAfter("(").substringBefore(")"),
                                            fontSize = 11.sp,
                                            color = if (isSelected) DeepGreenPrimary else Color.Gray,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // ==============================
                // 2. اختيار الموديل ورقم البوردة
                // ==============================
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(WarmYellowSecondary),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Memory,
                                    contentDescription = null,
                                    tint = DeepGreenPrimary,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = "2. بيانات البوردة والموديل الإلكتروني *",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    color = DeepGreenPrimary
                                )
                                Text(
                                    text = "اختر كود الموديل وسيريال البوردة المفحوصة",
                                    fontSize = 11.sp,
                                    color = Color.Gray
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(14.dp))

                        // Project Input: Free text or dropdown suggestion chips
                        Column {
                            OutlinedTextField(
                                value = customProjectName,
                                onValueChange = { customProjectName = it },
                                label = { Text("المشروع (Projects) 📁") },
                                placeholder = { Text("اكتب اسم المشروع بحرية (مثال: مشروع العدادات)") },
                                singleLine = true,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("project_name_input_qc"),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = DeepGreenPrimary,
                                    focusedLabelColor = DeepGreenPrimary
                                )
                            )

                            if (projects.isNotEmpty()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                LazyRow(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    items(projects) { proj ->
                                        val isSelected = customProjectName.trim() == proj.name.trim()
                                        FilterChip(
                                            selected = isSelected,
                                            onClick = {
                                                customProjectName = proj.name
                                                selectedProject = proj
                                            },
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
                        Spacer(modifier = Modifier.height(12.dp))

                        // Product Dropdown
                        ExposedDropdownMenuBox(
                            expanded = expandedProductDropdown,
                            onExpandedChange = { expandedProductDropdown = !expandedProductDropdown }
                        ) {
                            OutlinedTextField(
                                value = selectedProduct?.name ?: "اختر موديل البوردة",
                                onValueChange = {},
                                readOnly = true,
                                label = { Text("موديل البوردة (Model) *") },
                                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expandedProductDropdown) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .menuAnchor()
                                    .testTag("select_model_dropdown"),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = DeepGreenPrimary,
                                    focusedLabelColor = DeepGreenPrimary
                                )
                            )

                            ExposedDropdownMenu(
                                expanded = expandedProductDropdown,
                                onDismissRequest = { expandedProductDropdown = false }
                            ) {
                                products.forEach { prod ->
                                    DropdownMenuItem(
                                        text = {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween
                                            ) {
                                                Text(prod.name, fontWeight = FontWeight.Bold)
                                                Text("${prod.steps.size} مراحل", color = Color.Gray, fontSize = 11.sp)
                                            }
                                        },
                                        onClick = {
                                            selectedProduct = prod
                                            expandedProductDropdown = false
                                        }
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))

                        // Board Serial Number
                        OutlinedTextField(
                            value = boardSerial,
                            onValueChange = { boardSerial = it },
                            label = { Text("رقم سيريال / باركود البوردة (Serial No.) *") },
                            placeholder = { Text("مثال: SN-2026-0042") },
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("board_serial_input_qc"),
                            trailingIcon = {
                                if (boardSerial.isNotBlank()) {
                                    IconButton(onClick = { boardSerial = "" }) {
                                        Icon(imageVector = Icons.Default.Close, contentDescription = "مسح")
                                    }
                                }
                            },
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = DeepGreenPrimary,
                                focusedLabelColor = DeepGreenPrimary
                            )
                        )
                    }
                }

                // ==============================
                // 3. حالة الفحص (Inspection Status)
                // ==============================
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(selectedStatus.color),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = selectedStatus.icon,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = "3. نتيجة وحالة الفحص (Inspection Status) *",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    color = DeepGreenPrimary
                                )
                                Text(
                                    text = "حدد حالة البوردة سواء سليمة أو تحتاج إصلاح/Rework",
                                    fontSize = 11.sp,
                                    color = Color.Gray
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(14.dp))

                        // Status Options
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            InspectionStatus.values().forEach { status ->
                                val isSelected = selectedStatus == status
                                Surface(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .border(
                                            width = if (isSelected) 2.dp else 1.dp,
                                            color = if (isSelected) status.color else Color(0xFFE2E8F0),
                                            shape = RoundedCornerShape(12.dp)
                                        )
                                        .clickable {
                                            selectedStatus = status
                                            if (status == InspectionStatus.PASS) {
                                                smtDone.value = true
                                                thtDone.value = true
                                            }
                                        }
                                        .testTag("status_option_${status.name}"),
                                    color = if (isSelected) status.color.copy(alpha = 0.12f) else Color(0xFFF8FAF8)
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Icon(
                                                imageVector = status.icon,
                                                contentDescription = null,
                                                tint = status.color,
                                                modifier = Modifier.size(24.dp)
                                            )
                                            Spacer(modifier = Modifier.width(12.dp))
                                            Column {
                                                Text(
                                                    text = status.title,
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 14.sp,
                                                    color = if (isSelected) status.color else Color(0xFF1E293B)
                                                )
                                                Text(
                                                    text = status.description,
                                                    fontSize = 11.sp,
                                                    color = Color.Gray
                                                )
                                            }
                                        }

                                        if (isSelected) {
                                            Icon(
                                                imageVector = Icons.Default.Check,
                                                contentDescription = null,
                                                tint = status.color,
                                                modifier = Modifier.size(20.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // ==============================
                // 4. مراحل الفحص (Checklist)
                // ==============================
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "4. خطوات ومراحل فحص العمليات:",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            color = DeepGreenPrimary
                        )
                        Text(
                            text = "أضف ملاحظاتك ثم أكد التعديل (تم التعديل ✔) لتتغير حالة البوردة تلقائياً إلى [تم الفحص]",
                            fontSize = 11.sp,
                            color = Color.Gray
                        )

                        Spacer(modifier = Modifier.height(10.dp))

                        // 1. SMT Step
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (smtDone.value) Color(0xFFF0FDF4) else Color(0xFFF8FAFC)
                            ),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp,
                                if (smtDone.value) Color(0xFF86EFAC) else Color(0xFFE2E8F0)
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
                                            checked = smtDone.value,
                                            onCheckedChange = { smtDone.value = it },
                                            colors = CheckboxDefaults.colors(checkedColor = DeepGreenPrimary)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "مرحلة السطحي (SMT)",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            color = if (smtDone.value) StatusSuccess else Color.Black
                                        )
                                    }

                                    Surface(
                                        onClick = { smtConfirmed.value = !smtConfirmed.value },
                                        shape = RoundedCornerShape(20.dp),
                                        color = if (smtConfirmed.value) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                                    ) {
                                        Text(
                                            text = if (smtConfirmed.value) "تم التعديل ✔" else "تأكيد التعديل",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (smtConfirmed.value) StatusSuccess else Color(0xFFB45309),
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        )
                                    }
                                }

                                OutlinedTextField(
                                    value = smtNotes.value,
                                    onValueChange = {
                                        smtNotes.value = it
                                        smtConfirmed.value = false
                                    },
                                    placeholder = { Text("ملاحظات SMT (لحام بارد، تعديل مكون، إعادة لحام...)") },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 6.dp),
                                    textStyle = androidx.compose.ui.text.TextStyle(fontSize = 12.sp)
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        // 2. Through-Hole Step
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (thtDone.value) Color(0xFFF0FDF4) else Color(0xFFF8FAFC)
                            ),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp,
                                if (thtDone.value) Color(0xFF86EFAC) else Color(0xFFE2E8F0)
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
                                            checked = thtDone.value,
                                            onCheckedChange = { thtDone.value = it },
                                            colors = CheckboxDefaults.colors(checkedColor = DeepGreenPrimary)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "مرحلة الثقوب (Through-Hole / THT)",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            color = if (thtDone.value) StatusSuccess else Color.Black
                                        )
                                    }

                                    Surface(
                                        onClick = { thtConfirmed.value = !thtConfirmed.value },
                                        shape = RoundedCornerShape(20.dp),
                                        color = if (thtConfirmed.value) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                                    ) {
                                        Text(
                                            text = if (thtConfirmed.value) "تم التعديل ✔" else "تأكيد التعديل",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (thtConfirmed.value) StatusSuccess else Color(0xFFB45309),
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        )
                                    }
                                }

                                OutlinedTextField(
                                    value = thtNotes.value,
                                    onValueChange = {
                                        thtNotes.value = it
                                        thtConfirmed.value = false
                                    },
                                    placeholder = { Text("ملاحظات Through-Hole (تنظيف زوائد، لحام يدوي...)") },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 6.dp),
                                    textStyle = androidx.compose.ui.text.TextStyle(fontSize = 12.sp)
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        // 3. Function (الفحص الوظيفي) Step
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (funcDone.value) Color(0xFFF0FDF4) else Color(0xFFF8FAFC)
                            ),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp,
                                if (funcDone.value) Color(0xFF86EFAC) else Color(0xFFE2E8F0)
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
                                            checked = funcDone.value,
                                            onCheckedChange = { funcDone.value = it },
                                            colors = CheckboxDefaults.colors(checkedColor = DeepGreenPrimary)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "مرحلة الفحص الوظيفي (Function)",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 14.sp,
                                            color = if (funcDone.value) StatusSuccess else Color.Black
                                        )
                                    }

                                    Surface(
                                        onClick = { funcConfirmed.value = !funcConfirmed.value },
                                        shape = RoundedCornerShape(20.dp),
                                        color = if (funcConfirmed.value) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                                    ) {
                                        Text(
                                            text = if (funcConfirmed.value) "تم التعديل ✔" else "تأكيد التعديل",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (funcConfirmed.value) StatusSuccess else Color(0xFFB45309),
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        )
                                    }
                                }

                                OutlinedTextField(
                                    value = funcNotes.value,
                                    onValueChange = {
                                        funcNotes.value = it
                                        funcConfirmed.value = false
                                    },
                                    placeholder = { Text("ملاحظات الفحص الوظيفي (استجابة الكارت، الإشارات، خرج الجهد...)") },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 6.dp),
                                    textStyle = androidx.compose.ui.text.TextStyle(fontSize = 12.sp)
                                )
                            }
                        }
                    }
                }

                // ==============================
                // 5. الملاحظات العامة والصور
                // ==============================
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "5. ملاحظات إضافية وتوثيق بالصور:",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            color = DeepGreenPrimary
                        )

                        Spacer(modifier = Modifier.height(10.dp))

                        OutlinedTextField(
                            value = generalNotes,
                            onValueChange = { generalNotes = it },
                            placeholder = { Text("اكتب أي ملاحظات أو أسباب الإصلاح...") },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 2
                        )

                        Spacer(modifier = Modifier.height(12.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedButton(
                                onClick = { cameraLauncher.launch(null) },
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("qc_camera_button")
                            ) {
                                Icon(imageVector = Icons.Default.CameraAlt, contentDescription = null, tint = DeepGreenPrimary, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("تصوير بالكاميرا", fontSize = 12.sp)
                            }

                            OutlinedButton(
                                onClick = {
                                    galleryLauncher.launch(
                                        androidx.activity.result.PickVisualMediaRequest(
                                            ActivityResultContracts.PickVisualMedia.ImageOnly
                                        )
                                    )
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("qc_gallery_button")
                            ) {
                                Icon(imageVector = Icons.Default.PhotoLibrary, contentDescription = null, tint = WarmYellowSecondary, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("اختيار من الاستوديو", fontSize = 12.sp)
                            }
                        }

                        if (photosList.isNotEmpty()) {
                            Spacer(modifier = Modifier.height(10.dp))
                            LazyRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                items(photosList) { photoBase64 ->
                                    val bitmap = remember(photoBase64) {
                                        PhotoUtils.base64ToBitmap(photoBase64)
                                    }
                                    if (bitmap != null) {
                                        Box(
                                            modifier = Modifier
                                                .size(80.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .border(1.dp, Color(0xFFCBD5E1), RoundedCornerShape(8.dp))
                                                .clickable { viewingPhoto = photoBase64 }
                                        ) {
                                            Image(
                                                bitmap = bitmap.asImageBitmap(),
                                                contentDescription = "صورة الملاحظة",
                                                modifier = Modifier.fillMaxSize(),
                                                contentScale = ContentScale.Crop
                                            )

                                            IconButton(
                                                onClick = { photosList.remove(photoBase64) },
                                                modifier = Modifier
                                                    .align(Alignment.TopEnd)
                                                    .size(24.dp)
                                                    .background(Color.Black.copy(alpha = 0.6f), CircleShape)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Default.Close,
                                                    contentDescription = "حذف",
                                                    tint = Color.White,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(14.dp))

                        // Voice Notes Widget
                        VoiceNoteWidget(
                            voiceNotes = voiceNotesList.toList(),
                            onAddVoiceNote = { voiceNotesList.add(it) },
                            onDeleteVoiceNote = { voiceNotesList.removeAt(it) }
                        )
                    }
                }

                // ==============================
                // أزرار الحفظ والإرسال
                // ==============================
                val canSubmit = boardSerial.isNotBlank() && selectedProduct != null

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = {
                            if (canSubmit) {
                                val hasUnconfirmed = (smtNotes.value.isNotBlank() && !smtConfirmed.value) ||
                                    (thtNotes.value.isNotBlank() && !thtConfirmed.value) ||
                                    (funcNotes.value.isNotBlank() && !funcConfirmed.value)

                                val calculatedFinalStatus = if (selectedStatus.isCompleted && !hasUnconfirmed) "تم الإصلاح" else "قيد الإصلاح"
                                val finalProjectName = customProjectName.trim().ifBlank { selectedProject?.name ?: "" }
                                val finalProjectId = projects.firstOrNull { it.name == finalProjectName }?.id ?: selectedProject?.id ?: ""
                                val matchedTech = technicians.firstOrNull {
                                    it.name == selectedTechName || it.name.substringBefore(" ") == selectedTechName.substringBefore(" ")
                                }

                                val record = BoardRecord(
                                    productId = selectedProduct!!.id,
                                    productName = selectedProduct!!.name,
                                    boardSerial = boardSerial.trim(),
                                    projectId = finalProjectId,
                                    projectName = finalProjectName,
                                    inspectionStatus = calculatedFinalStatus,
                                    entryTime = Timestamp.now(),
                                    modifiedTime = Timestamp.now(),
                                    exitTime = if (calculatedFinalStatus == "تم الإصلاح") Timestamp.now() else null,
                                    checklist = listOf(
                                        ChecklistItem("SMT", smtDone.value, smtNotes.value, smtConfirmed.value).toMap(),
                                        ChecklistItem("Through-Hole (THT)", thtDone.value, thtNotes.value, thtConfirmed.value).toMap(),
                                        ChecklistItem("Function (الفحص الوظيفي)", funcDone.value, funcNotes.value, funcConfirmed.value).toMap()
                                    ),
                                    tags = listOf(selectedStatus.title),
                                    generalNotes = generalNotes.trim(),
                                    photos = photosList.toList(),
                                    voiceNotes = voiceNotesList.toList(),
                                    isCompleted = calculatedFinalStatus == "تم الإصلاح",
                                    technicianName = selectedTechName,
                                    technicianId = matchedTech?.id ?: "",
                                    userId = ""
                                )
                                onSaveRecord(record, false)
                                lastSavedMessage = "تم حفظ فحص البوردة '${boardSerial.trim()}' بحالة [$calculatedFinalStatus] بنجاح"
                                // Clear form for next entry
                                boardSerial = ""
                                smtNotes.value = ""
                                smtConfirmed.value = false
                                thtNotes.value = ""
                                thtConfirmed.value = false
                                funcNotes.value = ""
                                funcConfirmed.value = false
                                generalNotes = ""
                                photosList.clear()
                                voiceNotesList.clear()
                                selectedStatus = InspectionStatus.PASS
                            }
                        },
                        enabled = canSubmit,
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                        modifier = Modifier
                            .weight(1f)
                            .height(52.dp)
                            .testTag("save_and_next_qc_button")
                    ) {
                        Icon(imageVector = Icons.Default.Save, contentDescription = null, tint = AccentGold)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "حفظ وإدخال بوردة تالية",
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            color = Color.White
                        )
                    }

                    OutlinedButton(
                        onClick = {
                            boardSerial = ""
                            smtNotes.value = ""
                            smtConfirmed.value = false
                            thtNotes.value = ""
                            thtConfirmed.value = false
                            funcNotes.value = ""
                            funcConfirmed.value = false
                            generalNotes = ""
                            photosList.clear()
                            voiceNotesList.clear()
                            selectedStatus = InspectionStatus.PASS
                        },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .height(52.dp)
                            .testTag("reset_qc_form_button")
                    ) {
                        Icon(imageVector = Icons.Default.RestartAlt, contentDescription = null, tint = DeepGreenPrimary)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("مسح", fontSize = 13.sp)
                    }
                }

                // ==============================
                // 6. سجل آخر الفحوصات المسجلة اليوم
                // ==============================
                Spacer(modifier = Modifier.height(10.dp))
                HorizontalDivider(color = Color(0xFFE2E8F0))
                Spacer(modifier = Modifier.height(10.dp))

                Text(
                    text = "سجل آخر الفحوصات المسجلة حديثاً (${recentRecords.size}):",
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    color = DeepGreenPrimary
                )

                if (recentRecords.isEmpty()) {
                    Text(
                        text = "لا توجد فحوصات مسجلة اليوم بعد",
                        fontSize = 12.sp,
                        color = Color.Gray
                    )
                } else {
                    recentRecords.take(10).forEach { rec ->
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            elevation = CardDefaults.cardElevation(1.dp)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column {
                                    Text(
                                        text = rec.boardSerial,
                                        fontWeight = FontWeight.Black,
                                        fontSize = 15.sp,
                                        color = Color(0xFF0F172A)
                                    )
                                    Text(
                                        text = "${rec.productName} | الفنية: ${rec.technicianName}",
                                        fontSize = 12.sp,
                                        color = Color.DarkGray
                                    )
                                    if (rec.tags.isNotEmpty()) {
                                        Text(
                                            text = rec.tags.joinToString(" - "),
                                            fontSize = 11.sp,
                                            color = if (rec.isCompleted) StatusSuccess else StatusRework,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }

                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    color = if (rec.isCompleted) Color(0xFFDCFCE7) else Color(0xFFFEF3C7)
                                ) {
                                    Text(
                                        text = if (rec.isCompleted) "سليم ✓" else "يحتاج صيانة ⚠",
                                        color = if (rec.isCompleted) StatusSuccess else Color(0xFFB45309),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(40.dp))
            }
        }
    }

    if (viewingPhoto != null) {
        PhotoViewerDialog(
            photoBase64 = viewingPhoto!!,
            onDismiss = { viewingPhoto = null }
        )
    }
}
