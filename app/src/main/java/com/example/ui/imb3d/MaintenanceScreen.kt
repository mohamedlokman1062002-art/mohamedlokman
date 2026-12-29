package com.example.ui.imb3d

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.BoardRecord
import com.example.data.model.ImbDefectItem
import com.example.data.model.Technician
import com.example.ui.theme.AccentGold

private val MaintBg = Color(0xFF0B1120)
private val MaintCard = Color(0xFF0F172A)
private val MaintSurface = Color(0xFF1E293B)
private val MaintBorder = Color(0xFF334155)
private val EmeraldGreen = Color(0xFF16A34A)

@Composable
fun MaintenanceScreen(
    boardRecords: List<BoardRecord>,
    currentTechnician: Technician,
    initialSerial: String = "",
    onBack: () -> Unit,
    onMarkRepaired: (boardRecordId: String, defectId: String) -> Unit,
    modifier: Modifier = Modifier
) {
    val imbBoards = remember(boardRecords) {
        boardRecords.filter { rec ->
            val has3dItems = rec.checklist.any { ImbDefectItem.fromMap(it) != null }
            has3dItems || rec.tags.contains("3D-IMB") || rec.tags.contains("3D-PCB")
        }.sortedByDescending { it.updatedAt ?: it.createdAt }
    }

    var searchQuery by rememberSaveable { mutableStateOf(initialSerial) }
    var selectedRecordId by rememberSaveable {
        mutableStateOf(
            if (initialSerial.isNotBlank()) {
                imbBoards.firstOrNull { it.boardSerial.equals(initialSerial.trim(), ignoreCase = true) }?.id ?: ""
            } else {
                imbBoards.firstOrNull()?.id ?: ""
            }
        )
    }

    val filteredBoards = remember(imbBoards, searchQuery) {
        if (searchQuery.isBlank()) imbBoards
        else imbBoards.filter {
            it.boardSerial.contains(searchQuery.trim(), ignoreCase = true) ||
                it.productName.contains(searchQuery.trim(), ignoreCase = true) ||
                it.technicianName.contains(searchQuery.trim(), ignoreCase = true)
        }
    }

    val selectedBoard = remember(imbBoards, filteredBoards, selectedRecordId) {
        imbBoards.firstOrNull { it.id == selectedRecordId } ?: filteredBoards.firstOrNull()
    }

    val selectedDefects = remember(selectedBoard) {
        selectedBoard?.checklist?.mapNotNull { ImbDefectItem.fromMap(it) } ?: emptyList()
    }

    val activeDefectCount = remember(selectedDefects) {
        selectedDefects.count { !it.isRepaired() }
    }

    val controller = remember { Imb3dController() }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaintBg)
    ) {
        // Header + Search + Board Selector
        Surface(color = MaintCard, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.testTag("maintenance_back_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "رجوع",
                                tint = Color.White
                            )
                        }
                        Spacer(modifier = Modifier.width(4.dp))
                        Column {
                            Text(
                                text = "🔧 صفحة الصيانة (Maintenance)",
                                color = Color.White,
                                fontWeight = FontWeight.Black,
                                fontSize = 16.sp
                            )
                            Text(
                                text = "فني الصيانة الحالي: ${currentTechnician.name}",
                                color = Color(0xFF94A3B8),
                                fontSize = 11.sp
                            )
                        }
                    }

                    if (selectedBoard != null) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (activeDefectCount > 0) Color(0xFF7F1D1D) else Color(0xFF14532D)
                        ) {
                            Text(
                                text = if (activeDefectCount > 0) "⏳ قيد الإصلاح ($activeDefectCount)" else "✔ تم الإصلاح",
                                color = if (activeDefectCount > 0) Color(0xFFFECACA) else Color(0xFF86EFAC),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("ابحث باسم البوردة أو رقم السيريال...", fontSize = 12.sp) },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Default.Search,
                            contentDescription = "بحث",
                            tint = AccentGold
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("maintenance_search_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedBorderColor = AccentGold,
                        unfocusedBorderColor = MaintBorder,
                        focusedContainerColor = MaintSurface,
                        unfocusedContainerColor = MaintSurface
                    )
                )

                if (filteredBoards.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(filteredBoards, key = { it.id }) { board ->
                            val isSelected = selectedBoard?.id == board.id
                            val items3d = board.checklist.mapNotNull { ImbDefectItem.fromMap(it) }
                            val openDef = items3d.count { !it.isRepaired() }
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (isSelected) Color(0xFF1E3A8A) else MaintSurface,
                                border = BorderStroke(
                                    width = if (isSelected) 1.5.dp else 1.dp,
                                    color = if (isSelected) AccentGold else if (openDef > 0) Color(0xFFEF4444) else MaintBorder
                                ),
                                modifier = Modifier
                                    .clickable { selectedRecordId = board.id }
                                    .testTag("maint_board_chip_${board.boardSerial}")
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                ) {
                                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                        Text(
                                            text = "${board.productName.ifBlank { "PCB" }} #${board.boardSerial}",
                                            color = Color.White,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 12.sp
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(
                                        text = if (openDef > 0) "🔴 $openDef" else "✅",
                                        fontSize = 11.sp,
                                        color = if (openDef > 0) Color(0xFFFCA5A5) else Color(0xFF86EFAC),
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        if (selectedBoard == null) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        imageVector = Icons.Default.Build,
                        contentDescription = null,
                        tint = Color(0xFF64748B),
                        modifier = Modifier.size(44.dp)
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = "لا توجد بوردات مسجلة بأعطال في الصيانة حالياً.",
                        color = Color(0xFF94A3B8),
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            // 3D WebView in Maintenance mode (Red pulsing defective parts)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(0.54f)
            ) {
                Imb3dWebViewHost(
                    mode = "maintenance",
                    defects = selectedDefects,
                    boardModel = selectedBoard.productName.ifBlank { "IMB-142" },
                    controller = controller,
                    onDefectRepaired = { defectId ->
                        onMarkRepaired(selectedBoard.id, defectId)
                    },
                    modifier = Modifier.fillMaxSize()
                )
            }

            // Bottom Maintenance Action List
            Surface(
                color = MaintCard,
                shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
                border = BorderStroke(1.dp, MaintBorder),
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
                        Text(
                            text = "أعطال ${selectedBoard.productName.ifBlank { "البوردة" }} #${selectedBoard.boardSerial} (${selectedDefects.size})",
                            color = Color.White,
                            fontWeight = FontWeight.Black,
                            fontSize = 14.sp
                        )
                        Text(
                            text = "اضغط على المكوّن الأحمر في 3D أو على الزر للإصلاح",
                            color = Color(0xFF94A3B8),
                            fontSize = 10.sp
                        )
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    if (selectedDefects.isEmpty()) {
                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            Text(
                                text = "لا توجد أعطال مكونات 3D مسجلة على هذه البوردة.",
                                color = Color(0xFF94A3B8),
                                fontSize = 12.sp
                            )
                        }
                    } else {
                        LazyColumn(
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            contentPadding = PaddingValues(bottom = 12.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(selectedDefects, key = { it.id }) { def ->
                                val isFixed = def.isRepaired()
                                Card(
                                    shape = RoundedCornerShape(12.dp),
                                    colors = CardDefaults.cardColors(
                                        containerColor = if (isFixed) Color(0xFF052E16) else Color(0xFF1E293B)
                                    ),
                                    border = BorderStroke(
                                        1.dp,
                                        if (isFixed) EmeraldGreen.copy(alpha = 0.5f) else Color(0xFFEF4444).copy(alpha = 0.6f)
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { controller.focusComponent(def.componentId) }
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Icon(
                                                    imageVector = if (isFixed) Icons.Default.CheckCircle else Icons.Default.WarningAmber,
                                                    contentDescription = null,
                                                    tint = if (isFixed) EmeraldGreen else Color(0xFFF87171),
                                                    modifier = Modifier.size(18.dp)
                                                )
                                                Spacer(modifier = Modifier.width(6.dp))
                                                Text(
                                                    text = def.componentName,
                                                    color = Color.White,
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 13.sp
                                                )
                                            }
                                            if (def.channelType.isNotBlank()) {
                                                Text(
                                                    text = "الوضع: ${def.channelType}",
                                                    color = Color(0xFF93C5FD),
                                                    fontSize = 11.sp,
                                                    modifier = Modifier.padding(top = 2.dp)
                                                )
                                            }
                                            Text(
                                                text = "العطل: ${def.defectAction}",
                                                color = if (isFixed) Color(0xFFBBF7D0) else Color(0xFFFECACA),
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.padding(top = 2.dp)
                                            )
                                            Text(
                                                text = "بواسطة: ${def.loggedBy} • ${def.loggedAt}",
                                                color = Color(0xFF94A3B8),
                                                fontSize = 10.sp,
                                                modifier = Modifier.padding(top = 2.dp)
                                            )
                                            if (isFixed && def.repairedBy.isNotBlank()) {
                                                Text(
                                                    text = "✔ تم الإصلاح بواسطة ${def.repairedBy} (${def.repairedAt})",
                                                    color = Color(0xFF4ADE80),
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    modifier = Modifier.padding(top = 2.dp)
                                                )
                                            }
                                        }

                                        if (!isFixed) {
                                            Spacer(modifier = Modifier.width(8.dp))
                                            Button(
                                                onClick = { onMarkRepaired(selectedBoard.id, def.id) },
                                                colors = ButtonDefaults.buttonColors(containerColor = EmeraldGreen),
                                                shape = RoundedCornerShape(10.dp),
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                                modifier = Modifier.testTag("repair_btn_${def.id}")
                                            ) {
                                                Text(
                                                    text = "إصلاح",
                                                    color = Color.White,
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 12.sp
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
    }
}
