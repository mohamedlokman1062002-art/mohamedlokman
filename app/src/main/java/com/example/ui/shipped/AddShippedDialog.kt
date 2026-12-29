package com.example.ui.shipped

import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.Product
import com.example.data.model.ShippedProduct
import com.example.data.model.Technician
import com.example.ui.common.PhotoUtils
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.WarmYellowSecondary
import com.google.firebase.Timestamp
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddShippedDialog(
    products: List<Product>,
    currentTechnician: Technician,
    onDismiss: () -> Unit,
    onSaveShipped: (ShippedProduct) -> Unit
) {
    val context = LocalContext.current
    var selectedProduct by remember { mutableStateOf(products.firstOrNull()) }
    var expandedProductDropdown by remember { mutableStateOf(false) }

    var quantityStr by remember { mutableStateOf("") }
    var projectName by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var photoBase64 by remember { mutableStateOf<String?>(null) }

    val currentDate = remember { Date() }
    val dayOfWeekArabic = remember(currentDate) {
        val cal = Calendar.getInstance().apply { time = currentDate }
        when (cal.get(Calendar.DAY_OF_WEEK)) {
            Calendar.SUNDAY -> "الأحد"
            Calendar.MONDAY -> "الإثنين"
            Calendar.TUESDAY -> "الثلاثاء"
            Calendar.WEDNESDAY -> "الأربعاء"
            Calendar.THURSDAY -> "الخميس"
            Calendar.FRIDAY -> "الجمعة"
            Calendar.SATURDAY -> "السبت"
            else -> ""
        }
    }
    val timeFormat = remember { SimpleDateFormat("yyyy/MM/dd - hh:mm a", Locale.getDefault()) }

    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicturePreview()
    ) { bitmap: Bitmap? ->
        if (bitmap != null) {
            photoBase64 = PhotoUtils.bitmapToBase64(bitmap)
        }
    }

    val galleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            photoBase64 = PhotoUtils.uriToBase64(context, uri)
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "تسليم وتوريد منتجات لمشروع",
                fontWeight = FontWeight.Bold,
                fontSize = 18.sp,
                color = DeepGreenPrimary
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
            ) {
                // Product selector dropdown
                ExposedDropdownMenuBox(
                    expanded = expandedProductDropdown,
                    onExpandedChange = { expandedProductDropdown = !expandedProductDropdown }
                ) {
                    OutlinedTextField(
                        value = selectedProduct?.name ?: "اختر الموديل",
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("الموديل / المنتج *") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expandedProductDropdown) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .menuAnchor()
                    )

                    ExposedDropdownMenu(
                        expanded = expandedProductDropdown,
                        onDismissRequest = { expandedProductDropdown = false }
                    ) {
                        products.forEach { prod ->
                            DropdownMenuItem(
                                text = { Text(prod.name) },
                                onClick = {
                                    selectedProduct = prod
                                    expandedProductDropdown = false
                                }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                // Quantity
                OutlinedTextField(
                    value = quantityStr,
                    onValueChange = { quantityStr = it },
                    label = { Text("الكمية المسلمة (عدد الوحدات) *") },
                    placeholder = { Text("مثال: 50") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("shipped_quantity_input")
                )

                Spacer(modifier = Modifier.height(12.dp))

                // Project Name
                OutlinedTextField(
                    value = projectName,
                    onValueChange = { projectName = it },
                    label = { Text("اسم المشروع / العميل المستلم *") },
                    placeholder = { Text("مثال: مشروع العدادات الذكية - المرحلة 2") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("project_name_input")
                )

                Spacer(modifier = Modifier.height(14.dp))

                // Auto recorded day and time
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text("يوم التسليم (تلقائي):", fontSize = 11.sp, color = Color.Gray)
                        Text(dayOfWeekArabic, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = DeepGreenPrimary)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text("التاريخ والوقت:", fontSize = 11.sp, color = Color.Gray)
                        Text(timeFormat.format(currentDate), fontWeight = FontWeight.Bold, fontSize = 13.sp, color = DeepGreenPrimary)
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))
                Text("المسؤول عن التسليم: ${currentTechnician.name}", fontSize = 12.sp, color = Color.DarkGray)

                Spacer(modifier = Modifier.height(14.dp))

                // Notes
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("ملاحظات التسليم والتغليف") },
                    placeholder = { Text("مثال: تم التسليم مع تقرير الفحص والكابلات...") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 2
                )

                Spacer(modifier = Modifier.height(14.dp))

                // Photo
                Text("صورة إذن التسليم أو الشحنة (اختياري):", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Spacer(modifier = Modifier.height(6.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { cameraLauncher.launch(null) },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(imageVector = Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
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
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(imageVector = Icons.Default.PhotoLibrary, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("استوديو", fontSize = 11.sp)
                    }
                }

                if (photoBase64 != null) {
                    val bitmap = remember(photoBase64) { PhotoUtils.base64ToBitmap(photoBase64!!) }
                    if (bitmap != null) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Box(
                            modifier = Modifier
                                .size(90.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .border(1.dp, Color.Gray, RoundedCornerShape(8.dp))
                        ) {
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "صورة الشحنة",
                                modifier = Modifier.fillMaxSize(),
                                contentScale = ContentScale.Crop
                            )
                            IconButton(
                                onClick = { photoBase64 = null },
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .size(22.dp)
                            ) {
                                Icon(imageVector = Icons.Default.Close, contentDescription = "حذف", tint = Color.Red)
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val qty = quantityStr.toIntOrNull() ?: 0
                    if (selectedProduct != null && qty > 0 && projectName.isNotBlank()) {
                        val shipped = ShippedProduct(
                            productId = selectedProduct!!.id,
                            productName = selectedProduct!!.name,
                            quantity = qty,
                            projectName = projectName.trim(),
                            shippedDate = Timestamp(currentDate),
                            dayOfWeek = dayOfWeekArabic,
                            technicianName = currentTechnician.name,
                            userId = "",
                            notes = notes.trim(),
                            photo = photoBase64 ?: ""
                        )
                        onSaveShipped(shipped)
                        onDismiss()
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                enabled = selectedProduct != null && (quantityStr.toIntOrNull() ?: 0) > 0 && projectName.isNotBlank(),
                modifier = Modifier.testTag("submit_shipped_button")
            ) {
                Text("تسجيل التسليم", color = Color.White, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("إلغاء")
            }
        }
    )
}
