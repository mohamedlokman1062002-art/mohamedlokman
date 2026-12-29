package com.example.ui.shipped

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarToday
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.Product
import com.example.data.model.ShippedProduct
import com.example.data.model.Technician
import com.example.ui.common.PhotoUtils
import com.example.ui.common.PhotoViewerDialog
import com.example.ui.theme.AccentGold
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.StatusRework
import com.example.ui.theme.WarmYellowSecondary
import java.text.SimpleDateFormat
import java.util.Locale

@Composable
fun ShippedProductsScreen(
    shippedList: List<ShippedProduct>,
    products: List<Product>,
    currentTechnician: Technician,
    onBack: () -> Unit,
    onAddShipped: (ShippedProduct) -> Unit,
    onDeleteShipped: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val isEngineer = true
    val dateFormat = remember { SimpleDateFormat("yyyy/MM/dd - hh:mm a", Locale.getDefault()) }

    var searchQuery by remember { mutableStateOf("") }
    var showAddDialog by remember { mutableStateOf(false) }
    var viewingPhoto by remember { mutableStateOf<String?>(null) }
    var itemToDelete by remember { mutableStateOf<ShippedProduct?>(null) }

    val filteredList = remember(shippedList, searchQuery) {
        if (searchQuery.isBlank()) {
            shippedList
        } else {
            shippedList.filter {
                it.productName.contains(searchQuery.trim(), ignoreCase = true) ||
                        it.projectName.contains(searchQuery.trim(), ignoreCase = true) ||
                        it.technicianName.contains(searchQuery.trim(), ignoreCase = true)
            }
        }.sortedByDescending { it.shippedDate ?: it.createdAt }
    }

    val totalShippedUnits = shippedList.sumOf { it.quantity }

    if (itemToDelete != null) {
        AlertDialog(
            onDismissRequest = { itemToDelete = null },
            title = { Text("تأكيد حذف سجل الشحنة", fontWeight = FontWeight.Bold) },
            text = { Text("هل تريد حذف سجل تسليم ${itemToDelete?.quantity} وحدة من '${itemToDelete?.productName}' لمشروع '${itemToDelete?.projectName}'؟") },
            confirmButton = {
                Button(
                    onClick = {
                        itemToDelete?.let { onDeleteShipped(it.id) }
                        itemToDelete = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = StatusRework)
                ) {
                    Text("نعم، احذف السجل", color = Color.White)
                }
            },
            dismissButton = {
                TextButton(onClick = { itemToDelete = null }) {
                    Text("إلغاء")
                }
            }
        )
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFFF8FAF8))
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Header Bar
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
                            modifier = Modifier.testTag("back_button_shipped")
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
                                text = "المنتجات المُسلَّمة للمشاريع",
                                fontWeight = FontWeight.Black,
                                fontSize = 18.sp,
                                color = DeepGreenPrimary
                            )
                            Text(
                                text = "إجمالي: $totalShippedUnits وحدة مسلّمة في ${shippedList.size} شحنة",
                                fontSize = 11.sp,
                                color = Color.Gray
                            )
                        }
                    }
                }
            }

            // Search Box
            Column(modifier = Modifier.padding(16.dp)) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("بحث باسم الموديل أو المشروع أو الفني...") },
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
                        .testTag("search_shipped_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = DeepGreenPrimary,
                        unfocusedBorderColor = Color(0xFFD1D5DB),
                        focusedContainerColor = Color.White,
                        unfocusedContainerColor = Color.White
                    )
                )
            }

            // Shipments List
            if (filteredList.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            imageVector = Icons.Default.LocalShipping,
                            contentDescription = null,
                            tint = Color.LightGray,
                            modifier = Modifier.size(64.dp)
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = "لا توجد شحنات مسجلة بعد",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Gray
                        )
                        Text(
                            text = "اضغط على زر 'تسليم شحنة جديدة' بالأسفل لإضافة توريد",
                            fontSize = 12.sp,
                            color = Color.Gray
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 0.dp, bottom = 88.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(filteredList, key = { it.id }) { shipped ->
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("shipped_card_${shipped.id}"),
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                // Top row: Product + Quantity Badge
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column {
                                        Text(
                                            text = shipped.productName,
                                            fontWeight = FontWeight.Black,
                                            fontSize = 17.sp,
                                            color = Color(0xFF0F172A)
                                        )
                                        Text(
                                            text = "المشروع: ${shipped.projectName}",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.sp,
                                            color = DeepGreenPrimary
                                        )
                                    }

                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = SecondaryYellowContainer
                                    ) {
                                        Text(
                                            text = "${shipped.quantity} وحدة",
                                            fontWeight = FontWeight.Black,
                                            fontSize = 15.sp,
                                            color = Color(0xFF78350F),
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                        )
                                    }
                                }

                                Spacer(modifier = Modifier.height(10.dp))

                                // Date, Day, Technician
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            imageVector = Icons.Default.CalendarToday,
                                            contentDescription = null,
                                            tint = Color.Gray,
                                            modifier = Modifier.size(13.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = "${shipped.dayOfWeek} | ${shipped.shippedDate?.toDate()?.let { dateFormat.format(it) } ?: ""}",
                                            fontSize = 11.sp,
                                            color = Color.DarkGray
                                        )
                                    }

                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            imageVector = Icons.Default.Person,
                                            contentDescription = null,
                                            tint = Color.Gray,
                                            modifier = Modifier.size(13.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = shipped.technicianName,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Color.DarkGray
                                        )
                                    }
                                }

                                // Notes
                                if (shipped.notes.isNotBlank()) {
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = "ملاحظات: ${shipped.notes}",
                                        fontSize = 12.sp,
                                        color = Color.Gray
                                    )
                                }

                                // Photo & Delete (if QC Engineer)
                                if (shipped.photo.isNotBlank() || isEngineer) {
                                    Spacer(modifier = Modifier.height(10.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (shipped.photo.isNotBlank()) {
                                            val bitmap = remember(shipped.photo) {
                                                PhotoUtils.base64ToBitmap(shipped.photo)
                                            }
                                            if (bitmap != null) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    modifier = Modifier
                                                        .clip(RoundedCornerShape(6.dp))
                                                        .clickable { viewingPhoto = shipped.photo }
                                                        .background(Color(0xFFF1F5F9))
                                                        .padding(horizontal = 8.dp, vertical = 4.dp)
                                                ) {
                                                    Image(
                                                        bitmap = bitmap.asImageBitmap(),
                                                        contentDescription = "صورة الشحنة",
                                                        modifier = Modifier
                                                            .size(28.dp)
                                                            .clip(RoundedCornerShape(4.dp)),
                                                        contentScale = ContentScale.Crop
                                                    )
                                                    Spacer(modifier = Modifier.width(6.dp))
                                                    Text("عرض إذن التسليم", fontSize = 11.sp, color = DeepGreenPrimary)
                                                }
                                            }
                                        } else {
                                            Spacer(modifier = Modifier.width(1.dp))
                                        }

                                        if (isEngineer) {
                                            IconButton(
                                                onClick = { itemToDelete = shipped },
                                                modifier = Modifier.size(28.dp)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Default.Delete,
                                                    contentDescription = "حذف السجل",
                                                    tint = Color.LightGray,
                                                    modifier = Modifier.size(16.dp)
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

        // Add Shipment FAB
        ExtendedFloatingActionButton(
            onClick = { showAddDialog = true },
            icon = {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = "تسليم شحنة جديدة",
                    tint = DeepGreenPrimary
                )
            },
            text = {
                Text(
                    text = "تسليم شحنة جديدة",
                    fontWeight = FontWeight.Bold,
                    color = DeepGreenPrimary
                )
            },
            containerColor = WarmYellowSecondary,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp)
                .testTag("add_shipped_fab")
        )
    }

    if (showAddDialog) {
        AddShippedDialog(
            products = products,
            currentTechnician = currentTechnician,
            onDismiss = { showAddDialog = false },
            onSaveShipped = { shipped ->
                onAddShipped(shipped)
            }
        )
    }

    if (viewingPhoto != null) {
        PhotoViewerDialog(
            photoBase64 = viewingPhoto!!,
            onDismiss = { viewingPhoto = null }
        )
    }
}
