package com.example.ui.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.Technician
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.StatusRework
import com.example.ui.theme.WarmYellowSecondary

@Composable
fun TechnicianManagementDialog(
    techToEdit: Technician? = null,
    onDismiss: () -> Unit,
    onSaveTech: (name: String, role: String, pin: String, active: Boolean) -> Unit,
    onDeleteTech: ((String) -> Unit)? = null
) {
    var name by remember { mutableStateOf(techToEdit?.name ?: "") }
    var role by remember { mutableStateOf(techToEdit?.role ?: "technician") }
    var pin by remember { mutableStateOf(techToEdit?.pin ?: "1234") }
    var active by remember { mutableStateOf(techToEdit?.active ?: true) }

    var showDeleteConfirm by remember { mutableStateOf(false) }

    if (showDeleteConfirm && techToEdit != null) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("تأكيد حذف الحساب", fontWeight = FontWeight.Bold) },
            text = { Text("هل أنت متأكد من حذف حساب الفني '${techToEdit.name}' نهائياً؟") },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteConfirm = false
                        onDeleteTech?.invoke(techToEdit.id)
                        onDismiss()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = StatusRework)
                ) {
                    Text("نعم، احذف الحساب", color = Color.White)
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
                text = if (techToEdit == null) "إضافة فني / مسؤول جديد" else "تعديل حساب '${techToEdit.name}'",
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
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("اسم الفني / المهندس *") },
                    placeholder = { Text("مثال: فني 4 - محمد إبراهيم") },
                    singleLine = true,
                    leadingIcon = {
                        Icon(imageVector = Icons.Default.Person, contentDescription = null, tint = DeepGreenPrimary)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("tech_name_input")
                )

                Spacer(modifier = Modifier.height(14.dp))

                Text("نوع الصلاحية:", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Spacer(modifier = Modifier.height(6.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = role == "technician",
                        onClick = { role = "technician" },
                        label = { Text("فني جودة (Technician)") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = DeepGreenPrimary,
                            selectedLabelColor = Color.White
                        )
                    )

                    FilterChip(
                        selected = role == "qc_engineer",
                        onClick = { role = "qc_engineer" },
                        label = { Text("مهندس مسؤول (QC)") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = WarmYellowSecondary,
                            selectedLabelColor = Color.Black
                        )
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))

                OutlinedTextField(
                    value = pin,
                    onValueChange = { if (it.length <= 6) pin = it },
                    label = { Text("رمز PIN السريع للدخول *") },
                    placeholder = { Text("مثال: 4444") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    singleLine = true,
                    leadingIcon = {
                        Icon(imageVector = Icons.Default.Lock, contentDescription = null, tint = DeepGreenPrimary)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("tech_pin_input")
                )

                Spacer(modifier = Modifier.height(14.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("الحساب نشط (Active):", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = if (active) "يمكنه تسجيل الدخول وتسجيل الفحوصات" else "الحساب معطل مؤقتاً",
                            fontSize = 11.sp,
                            color = Color.Gray
                        )
                    }

                    Switch(
                        checked = active,
                        onCheckedChange = { active = it },
                        colors = SwitchDefaults.colors(checkedThumbColor = DeepGreenPrimary)
                    )
                }

                if (techToEdit != null && onDeleteTech != null) {
                    Spacer(modifier = Modifier.height(20.dp))
                    OutlinedButton(
                        onClick = { showDeleteConfirm = true },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("delete_tech_button"),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = StatusRework)
                    ) {
                        Icon(imageVector = Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("حذف حساب هذا الفني")
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (name.isNotBlank() && pin.isNotBlank()) {
                        onSaveTech(name.trim(), role, pin.trim(), active)
                        onDismiss()
                    }
                },
                modifier = Modifier.testTag("save_tech_button"),
                colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary),
                enabled = name.isNotBlank() && pin.isNotBlank()
            ) {
                Text("حفظ الحساب", color = Color.White, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("إلغاء")
            }
        }
    )
}
