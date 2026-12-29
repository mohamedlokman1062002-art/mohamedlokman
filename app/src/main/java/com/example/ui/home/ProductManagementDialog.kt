package com.example.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.Product
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.StatusRework

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProductManagementDialog(
    productToEdit: Product? = null,
    nextOrderIndex: Int = 1,
    onDismiss: () -> Unit,
    onSaveProduct: (name: String, steps: List<String>) -> Unit,
    onDeleteProduct: ((productId: String) -> Unit)? = null
) {
    var productName by remember { mutableStateOf(productToEdit?.name ?: "") }
    var newStepInput by remember { mutableStateOf("") }
    val stepsList = remember {
        mutableStateListOf<String>().apply {
            if (productToEdit != null && productToEdit.steps.isNotEmpty()) {
                addAll(productToEdit.steps)
            } else {
                addAll(listOf("SMT", "Through-Hole (THT)"))
            }
        }
    }

    var showDeleteConfirm by remember { mutableStateOf(false) }

    if (showDeleteConfirm && productToEdit != null) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("تأكيد حذف المنتج", fontWeight = FontWeight.Bold) },
            text = { Text("هل أنت متأكد من حذف المنتج '${productToEdit.name}' نهائياً من قاعدة البيانات؟") },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteConfirm = false
                        onDeleteProduct?.invoke(productToEdit.id)
                        onDismiss()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = StatusRework)
                ) {
                    Text("نعم، احذف المنتج", color = Color.White)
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
            Text(
                text = if (productToEdit == null) "إضافة موديل بوردة جديدة" else "تعديل موديل '${productToEdit.name}'",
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
                OutlinedTextField(
                    value = productName,
                    onValueChange = { productName = it },
                    label = { Text("اسم / كود الموديل (مثال: IMB-142)") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("product_name_input")
                )

                Spacer(modifier = Modifier.height(16.dp))

                Text(
                    text = "خطوات فحص الجودة المخصصة (Checklist Steps):",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color.DarkGray
                )

                Spacer(modifier = Modifier.height(8.dp))

                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    stepsList.forEachIndexed { index, step ->
                        InputChip(
                            selected = false,
                            onClick = { },
                            label = { Text(step) },
                            trailingIcon = {
                                IconButton(
                                    onClick = { stepsList.removeAt(index) },
                                    modifier = Modifier.size(18.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Close,
                                        contentDescription = "حذف الخطوة",
                                        tint = Color.Gray,
                                        modifier = Modifier.size(14.dp)
                                    )
                                }
                            },
                            colors = InputChipDefaults.inputChipColors(
                                containerColor = Color(0xFFF1F5F1)
                            )
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = newStepInput,
                        onValueChange = { newStepInput = it },
                        label = { Text("إضافة خطوة فحص جديدة") },
                        placeholder = { Text("مثال: Visual Inspection") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("new_step_input")
                    )

                    Spacer(modifier = Modifier.width(8.dp))

                    IconButton(
                        onClick = {
                            if (newStepInput.isNotBlank()) {
                                stepsList.add(newStepInput.trim())
                                newStepInput = ""
                            }
                        },
                        modifier = Modifier
                            .size(48.dp)
                            .testTag("add_step_button")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Add,
                            contentDescription = "إضافة",
                            tint = DeepGreenPrimary
                        )
                    }
                }

                if (productToEdit != null && onDeleteProduct != null) {
                    Spacer(modifier = Modifier.height(24.dp))
                    OutlinedButton(
                        onClick = { showDeleteConfirm = true },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("delete_product_button"),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = StatusRework)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Delete,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("حذف هذا المنتج من القائمة")
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (productName.isNotBlank()) {
                        val finalSteps = if (stepsList.isEmpty()) listOf("SMT", "Through-Hole") else stepsList.toList()
                        onSaveProduct(productName.trim(), finalSteps)
                        onDismiss()
                    }
                },
                modifier = Modifier.testTag("save_product_button"),
                colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                enabled = productName.isNotBlank()
            ) {
                Text("حفظ المنتج", color = Color.White, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.testTag("cancel_product_dialog")
            ) {
                Text("إلغاء")
            }
        }
    )
}
