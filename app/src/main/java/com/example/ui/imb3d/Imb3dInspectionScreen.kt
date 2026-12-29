package com.example.ui.imb3d

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AddAPhoto
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.BoardRecord
import com.example.data.model.ImbDefectItem
import com.example.data.model.Product
import com.example.data.model.Technician
import com.example.ui.common.PhotoUtils
import com.example.ui.theme.AccentGold
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val SlateBg = Color(0xFF0B1120)
private val SlateCard = Color(0xFF0F172A)
private val SlateBorder = Color(0xFF1E293B)
private val SlateSurface = Color(0xFF1E293B)
private val EmeraldAccent = Color(0xFF22C55E)

@Composable
fun Imb3dInspectionScreen(
    products: List<Product>,
    boardRecords: List<BoardRecord>,
    currentTechnician: Technician,
    initialSerial: String = "",
    onBack: () -> Unit,
    onOpenMaintenance: (String) -> Unit,
    onLogDefect: (boardSerial: String, productName: String, productId: String, defect: ImbDefectItem) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var boardSerial by rememberSaveable { mutableStateOf(initialSerial) }
    var selectedProductName by rememberSaveable {
        mutableStateOf(products.firstOrNull { it.name.contains("IMB", ignoreCase = true) }?.name ?: products.firstOrNull()?.name ?: "IMB-142")
    }
    var defectSearchQuery by rememberSaveable { mutableStateOf("") }
    var serialWarning by remember { mutableStateOf<String?>(null) }
    var photoBuiltCount by remember { mutableStateOf(0) }
    val imbController = remember { Imb3dController() }

    val modelOptions = remember(products) {
        if (products.isNotEmpty()) products.map { it.name }.distinct()
        else listOf(
            "IMB-142", "ODC-341", "IOTC-1041", "FRB", "FCT-941",
            "FCT Power", "OMM Power", "OMM-351", "OMM-851", "OMM EXT",
            "OAM-251", "OAM-250", "OAM-252", "ODM-250"
        )
    }

    val selectedProductId = remember(products, selectedProductName) {
        products.firstOrNull { it.name.equals(selectedProductName, ignoreCase = true) }?.id
            ?: "prod_${selectedProductName.lowercase().replace(Regex("[^a-z0-9]+"), "_")}"
    }

    LaunchedEffect(selectedProductName) {
        imbController.setBoardModel(selectedProductName)
    }

    val photoTo3dLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            val base64 = PhotoUtils.uriToBase64(context, uri)
            if (!base64.isNullOrBlank()) {
                val dataUrl = "data:image/jpeg;base64,$base64"
                imbController.buildFromPhoto(dataUrl, "top")
            }
        }
    }

    val recentBoards = remember(boardRecords) {
        boardRecords
            .filter { rec ->
                rec.checklist.any { ImbDefectItem.fromMap(it) != null } ||
                    rec.tags.contains("3D-IMB") ||
                    rec.tags.contains("3D-PCB") ||
                    rec.boardSerial.isNotBlank()
            }
            .distinctBy { it.boardSerial.trim().lowercase() }
            .sortedByDescending { it.updatedAt ?: it.createdAt }
    }

    val matchingRecord = remember(boardRecords, boardSerial) {
        val clean = boardSerial.trim()
        if (clean.isBlank()) null
        else boardRecords.firstOrNull { it.boardSerial.equals(clean, ignoreCase = true) }
    }

    val activeBoardDefects = remember(matchingRecord) {
        matchingRecord?.checklist?.mapNotNull { ImbDefectItem.fromMap(it) }?.reversed() ?: emptyList()
    }

    val filteredDefects = remember(activeBoardDefects, defectSearchQuery, boardSerial, selectedProductName) {
        val q = defectSearchQuery.trim()
        if (q.isBlank()) activeBoardDefects
        else activeBoardDefects.filter { def ->
            def.componentName.contains(q, ignoreCase = true) ||
                def.defectAction.contains(q, ignoreCase = true) ||
                def.channelType.contains(q, ignoreCase = true) ||
                def.loggedBy.contains(q, ignoreCase = true) ||
                boardSerial.contains(q, ignoreCase = true) ||
                selectedProductName.contains(q, ignoreCase = true)
        }
    }

    val unrepairedCount = remember(activeBoardDefects) {
        activeBoardDefects.count { !it.isRepaired() }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SlateBg)
    ) {
        // Dark Industrial Top Header
        Surface(
            color = SlateCard,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.testTag("imb3d_back_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "رجوع",
                                tint = Color.White
                            )
                        }
                        Spacer(modifier = Modifier.width(4.dp))
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = "فحص البوردات",
                                    color = Color.White,
                                    fontWeight = FontWeight.Black,
                                    fontSize = 17.sp
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Surface(
                                    shape = RoundedCornerShape(6.dp),
                                    color = Color(0xFF0F5132)
                                ) {
                                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                        Text(
                                            text = "3D PCB",
                                            color = AccentGold,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                            }
                            Text(
                                text = "الفني: ${currentTechnician.name}",
                                color = Color(0xFF94A3B8),
                                fontSize = 11.sp
                            )
                        }
                    }

                    Button(
                        onClick = { onOpenMaintenance(boardSerial.trim()) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626)),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.testTag("open_maintenance_from_3d")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Build,
                            contentDescription = "صفحة الصيانة",
                            tint = Color.White,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "الصيانة",
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))

                // 1) FIRST INPUT: Barcode / Serial Number at the top
                OutlinedTextField(
                    value = boardSerial,
                    onValueChange = {
                        boardSerial = it
                        serialWarning = null
                    },
                    label = { Text("1. باركود / سيريال البوردة", fontSize = 11.sp) },
                    placeholder = { Text("أدخل رقم السيريال أو الباركود...") },
                    singleLine = true,
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Default.QrCodeScanner,
                            contentDescription = "باركود البوردة",
                            tint = AccentGold
                        )
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("imb3d_serial_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedBorderColor = EmeraldAccent,
                        unfocusedBorderColor = SlateBorder,
                        focusedContainerColor = SlateSurface,
                        unfocusedContainerColor = SlateSurface,
                        focusedLabelColor = EmeraldAccent,
                        unfocusedLabelColor = Color(0xFF94A3B8)
                    )
                )

                Spacer(modifier = Modifier.height(6.dp))

                // 2) SECOND INPUT: Board Type / Model Selector immediately below Barcode
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        imageVector = Icons.Default.Memory,
                        contentDescription = "نوع البوردة",
                        tint = EmeraldAccent,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "2. نوع البوردة:",
                        color = AccentGold,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        items(modelOptions) { modelName ->
                            val isSelected = selectedProductName.equals(modelName, ignoreCase = true)
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (isSelected) Color(0xFF0F5132) else SlateSurface,
                                border = BorderStroke(1.dp, if (isSelected) EmeraldAccent else SlateBorder),
                                modifier = Modifier
                                    .clickable { selectedProductName = modelName }
                                    .testTag("model_chip_$modelName")
                            ) {
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Text(
                                        text = modelName,
                                        color = if (isSelected) AccentGold else Color.White,
                                        fontSize = 11.sp,
                                        fontWeight = if (isSelected) FontWeight.Black else FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))

                // 3) Photo-to-3D component builder row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            photoTo3dLauncher.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            )
                        },
                        border = BorderStroke(1.dp, EmeraldAccent),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .height(38.dp)
                            .testTag("build_3d_from_photo_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Default.AddAPhoto,
                            contentDescription = "بناء مكونات 3D من صورة",
                            tint = AccentGold,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = if (photoBuiltCount > 0) "استكمال 3D من صورة (+$photoBuiltCount مكون)" else "إضافة/بناء مكونات 3D من صورة",
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    if (photoBuiltCount > 0) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Color(0xFF7F1D1D),
                            modifier = Modifier
                                .height(38.dp)
                                .clickable {
                                    imbController.clearScannedParts()
                                    photoBuiltCount = 0
                                }
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 10.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Clear,
                                    contentDescription = "مسح المضاف",
                                    tint = Color.White,
                                    modifier = Modifier.size(14.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("مسح", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                if (serialWarning != null) {
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = serialWarning ?: "",
                        color = Color(0xFFF87171),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                // Quick serial switcher chips for recent boards
                if (recentBoards.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(6.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(recentBoards.take(8)) { rec ->
                            val isSelected = rec.boardSerial.equals(boardSerial.trim(), ignoreCase = true)
                            val defCount = rec.checklist.mapNotNull { ImbDefectItem.fromMap(it) }.count { !it.isRepaired() }
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (isSelected) Color(0xFF0F5132) else SlateSurface,
                                border = BorderStroke(1.dp, if (isSelected) EmeraldAccent else SlateBorder),
                                modifier = Modifier.clickable {
                                    boardSerial = rec.boardSerial
                                    if (rec.productName.isNotBlank()) {
                                        selectedProductName = rec.productName
                                    }
                                }
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                ) {
                                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                        Text(
                                            text = "${rec.productName.ifBlank { "PCB" }} #${rec.boardSerial}",
                                            color = Color.White,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    if (defCount > 0) {
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "($defCount)",
                                            color = Color(0xFFF87171),
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Black
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Interactive 3D Three.js WebView Canvas
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(0.54f)
        ) {
            Imb3dWebViewHost(
                mode = "inspection",
                defects = activeBoardDefects,
                boardModel = selectedProductName,
                controller = imbController,
                onDefectSelected = { compId, compName, section, channelType, defectAction ->
                    val serial = boardSerial.trim()
                    if (serial.isBlank()) {
                        serialWarning = "يرجى إدخال سيريال البوردة قبل تسجيل أي عطل!"
                        return@Imb3dWebViewHost
                    }
                    val nowStr = SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()).format(Date())
                    val defect = ImbDefectItem(
                        id = "def_${System.currentTimeMillis()}",
                        componentId = compId,
                        componentName = compName,
                        section = section,
                        channelType = channelType,
                        defectAction = defectAction,
                        loggedBy = currentTechnician.name,
                        loggedAt = nowStr,
                        status = "قيد الإصلاح"
                    )
                    onLogDefect(serial, selectedProductName, selectedProductId, defect)
                },
                onPhotoBuilt = { count ->
                    photoBuiltCount = count
                },
                modifier = Modifier.fillMaxSize()
            )
        }

        // Live Bottom Defect Sheet
        Surface(
            color = SlateCard,
            shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
            border = BorderStroke(1.dp, SlateBorder),
            modifier = Modifier
                .fillMaxWidth()
                .weight(0.46f)
        ) {
            Column(modifier = Modifier.fillMaxSize().padding(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "📋 سجل أعطال ($selectedProductName)",
                            color = Color.White,
                            fontWeight = FontWeight.Black,
                            fontSize = 13.sp
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (unrepairedCount > 0) Color(0xFF7F1D1D) else Color(0xFF14532D)
                        ) {
                            Text(
                                text = if (unrepairedCount > 0) "$unrepairedCount عطل نشط" else "سليمة / مكتملة",
                                color = if (unrepairedCount > 0) Color(0xFFFECACA) else Color(0xFF86EFAC),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                            )
                        }
                    }

                    Text(
                        text = "اضغط على المكون في 3D لتسجيل عطل",
                        color = Color(0xFF94A3B8),
                        fontSize = 10.sp
                    )
                }

                Spacer(modifier = Modifier.height(6.dp))

                // Quick Board/Component Search Bar
                OutlinedTextField(
                    value = defectSearchQuery,
                    onValueChange = { defectSearchQuery = it },
                    placeholder = { Text("بحث سريع باسم البوردة أو السيريال أو المكون...", fontSize = 11.sp) },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Default.Search,
                            contentDescription = "بحث",
                            tint = AccentGold,
                            modifier = Modifier.size(18.dp)
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(46.dp)
                        .testTag("imb3d_defect_search"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedBorderColor = AccentGold,
                        unfocusedBorderColor = SlateBorder,
                        focusedContainerColor = SlateSurface,
                        unfocusedContainerColor = SlateSurface
                    )
                )

                Spacer(modifier = Modifier.height(6.dp))

                if (filteredDefects.isEmpty()) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(
                                imageVector = Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = EmeraldAccent,
                                modifier = Modifier.size(28.dp)
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = if (boardSerial.isBlank()) "أدخل باركود/سيريال البوردة أولاً" else "لا توجد أعطال مطابقة للبوردة (${boardSerial.trim()})",
                                color = Color(0xFF94A3B8),
                                fontSize = 12.sp
                            )
                        }
                    }
                } else {
                    val hScroll = rememberScrollState()
                    Column(modifier = Modifier.fillMaxSize()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(hScroll)
                                .background(SlateSurface, RoundedCornerShape(8.dp))
                                .padding(horizontal = 8.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("الموديل", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(74.dp))
                            Text("السيريال", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(68.dp))
                            Text("المكون", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(120.dp))
                            Text("نوع القناة", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(105.dp))
                            Text("العطل / الإجراء", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(140.dp))
                            Text("بواسطة", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(100.dp))
                            Text("الوقت", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(96.dp))
                            Text("الحالة", color = AccentGold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(75.dp))
                        }

                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            items(filteredDefects, key = { it.id }) { defect ->
                                val isFixed = defect.isRepaired()
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(hScroll)
                                        .clickable { imbController.focusComponent(defect.componentId) }
                                        .padding(horizontal = 8.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(matchingRecord?.productName?.ifBlank { selectedProductName } ?: selectedProductName, color = EmeraldAccent, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(74.dp))
                                    Text(boardSerial.trim(), color = Color.White, fontSize = 11.sp, modifier = Modifier.width(68.dp))
                                    Text(defect.componentName, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(120.dp))
                                    Text(defect.channelType.ifBlank { "-" }, color = Color(0xFF93C5FD), fontSize = 10.sp, modifier = Modifier.width(105.dp))
                                    Text(defect.defectAction, color = Color(0xFFFCA5A5), fontSize = 11.sp, modifier = Modifier.width(140.dp))
                                    Text(defect.loggedBy, color = Color(0xFFCBD5E1), fontSize = 10.sp, modifier = Modifier.width(100.dp))
                                    Text(defect.loggedAt, color = Color(0xFF94A3B8), fontSize = 10.sp, modifier = Modifier.width(96.dp))
                                    Surface(
                                        shape = RoundedCornerShape(6.dp),
                                        color = if (isFixed) Color(0xFF14532D) else Color(0xFF7F1D1D),
                                        modifier = Modifier.width(75.dp)
                                    ) {
                                        Text(
                                            text = if (isFixed) "تم الإصلاح ✔" else "قيد الإصلاح",
                                            color = if (isFixed) Color(0xFF86EFAC) else Color(0xFFFECACA),
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                                HorizontalDivider(color = SlateBorder)
                            }
                        }
                    }
                }
            }
        }
    }
}
