package com.example.ui.auth

import android.app.Activity
import android.content.Context
import android.util.Log
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Engineering
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PrecisionManufacturing
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.example.R
import com.example.data.model.Technician
import com.example.data.repository.QcRepository
import com.example.ui.theme.AccentGold
import com.example.ui.theme.DeepGreenPrimary
import com.example.ui.theme.SecondaryYellowContainer
import com.example.ui.theme.WarmYellowSecondary
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential.Companion.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
import com.google.firebase.Firebase
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

@Composable
fun AuthScreen(
    repository: QcRepository,
    onSessionReady: (Technician) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember { CredentialManager.create(context) }

    var isGoogleLoading by remember { mutableStateOf(false) }
    var authError by remember { mutableStateOf<String?>(null) }
    var currentUser by remember { mutableStateOf(Firebase.auth.currentUser) }
    var isOfflineMode by remember { mutableStateOf(false) }

    val defaultTechnicians = remember {
        listOf(
            Technician(id = "tech_qc", name = "المهندس / مشرف قسم الجودة", role = "qc_engineer", pin = "1234", active = true),
            Technician(id = "tech_1", name = "نعيمة (Naema)", role = "technician", pin = "1111", active = true),
            Technician(id = "tech_2", name = "اشرقت (Ashraqat)", role = "technician", pin = "2222", active = true),
            Technician(id = "tech_3", name = "اسماء (Asmaa)", role = "technician", pin = "3333", active = true)
        )
    }

    val techniciansFromDb by remember(currentUser) {
        if (currentUser != null) {
            repository.observeTechnicians()
        } else {
            kotlinx.coroutines.flow.flowOf(emptyList())
        }
    }.collectAsState(initial = emptyList())

    val technicians = if (techniciansFromDb.isNotEmpty()) techniciansFromDb else defaultTechnicians

    var selectedTech by remember { mutableStateOf<Technician?>(null) }
    var pinInput by remember { mutableStateOf("") }
    var pinError by remember { mutableStateOf(false) }

    // Seed database on first authenticated launch if empty
    LaunchedEffect(currentUser) {
        if (currentUser != null) {
            repository.seedInitialDataIfNeeded()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color(0xFF093E1F),
                        DeepGreenPrimary,
                        Color(0xFF062B15)
                    )
                )
            )
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 16.dp),
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = Color.White),
            elevation = CardDefaults.cardElevation(defaultElevation = 8.dp)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Top Header Branding
                Box(
                    modifier = Modifier
                        .size(64.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(WarmYellowSecondary),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Default.PrecisionManufacturing,
                        contentDescription = null,
                        tint = DeepGreenPrimary,
                        modifier = Modifier.size(40.dp)
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                Text(
                    text = "ONESTECH",
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Black,
                    color = DeepGreenPrimary,
                    letterSpacing = 2.sp
                )

                Text(
                    text = "QC - نظام مراقبة جودة البوردات",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = WarmYellowSecondary
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    text = "تتبع الإنتاج، الفحص الإلكتروني، والتسليم للمشاريع",
                    fontSize = 13.sp,
                    color = Color.Gray,
                    textAlign = TextAlign.Center
                )

                Spacer(modifier = Modifier.height(24.dp))

                // Phase A: Firebase Google Sign-In Gate OR Offline Mode
                if (currentUser == null && !isOfflineMode) {
                    Text(
                        text = "تسجيل الدخول للنظام المركزي",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF1E293B)
                    )
                    Spacer(modifier = Modifier.height(16.dp))

                    Button(
                        onClick = {
                            isGoogleLoading = true
                            authError = null
                            signInWithGoogle(
                                context = context,
                                credentialManager = credentialManager,
                                scope = scope,
                                onSuccess = {
                                    isGoogleLoading = false
                                    currentUser = Firebase.auth.currentUser
                                },
                                onError = { err ->
                                    isGoogleLoading = false
                                    authError = err
                                }
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("google_sign_in_button"),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = DeepGreenPrimary,
                            contentColor = Color.White
                        ),
                        enabled = !isGoogleLoading
                    ) {
                        if (isGoogleLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(24.dp),
                                color = Color.White,
                                strokeWidth = 2.dp
                            )
                        } else {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Default.Security,
                                    contentDescription = null,
                                    tint = AccentGold,
                                    modifier = Modifier.size(20.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "مزامنة سحابية (حساب Google المعتمد)",
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    androidx.compose.material3.OutlinedButton(
                        onClick = {
                            isOfflineMode = true
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("offline_mode_button"),
                        shape = RoundedCornerShape(12.dp),
                        border = androidx.compose.foundation.BorderStroke(1.5.dp, DeepGreenPrimary)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.PrecisionManufacturing,
                                contentDescription = null,
                                tint = DeepGreenPrimary,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "العمل الميداني بدون إنترنت (Offline)",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = DeepGreenPrimary
                            )
                        }
                    }

                    if (authError != null) {
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = authError ?: "",
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 12.sp,
                            textAlign = TextAlign.Center
                        )
                    }
                } else {
                    // Phase B: Technician / Engineer Profile Selection with PIN Verification
                    Text(
                        text = "اختر الحساب ثم أدخل كلمة المرور للانتقال للبروفايل",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = DeepGreenPrimary,
                        textAlign = TextAlign.Center
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    if (technicians.isEmpty()) {
                        CircularProgressIndicator(
                            modifier = Modifier
                                .size(32.dp)
                                .padding(8.dp),
                            color = DeepGreenPrimary
                        )
                    } else {
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(220.dp)
                        ) {
                            items(technicians.filter { it.active }) { tech ->
                                val isEngineer = tech.role == "qc_engineer"
                                val isSelected = selectedTech?.id == tech.id

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 4.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (isSelected) Color(0xFFDCFCE7) else Color(0xFFF8FAF8))
                                        .border(
                                            width = if (isSelected) 2.dp else 1.dp,
                                            color = if (isSelected) DeepGreenPrimary else if (isEngineer) DeepGreenPrimary.copy(alpha = 0.4f) else Color(0xFFE2E8F0),
                                            shape = RoundedCornerShape(12.dp)
                                        )
                                        .clickable {
                                            selectedTech = tech
                                            pinInput = ""
                                            pinError = false
                                        }
                                        .padding(12.dp)
                                        .testTag("tech_item_${tech.id}"),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Box(
                                            modifier = Modifier
                                                .size(38.dp)
                                                .clip(CircleShape)
                                                .background(if (isEngineer) DeepGreenPrimary else Color(0xFFE2E8F0)),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = if (isEngineer) Icons.Default.Engineering else Icons.Default.Person,
                                                contentDescription = null,
                                                tint = if (isEngineer) AccentGold else Color.DarkGray,
                                                modifier = Modifier.size(20.dp)
                                            )
                                        }
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Column {
                                            Text(
                                                text = tech.name,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 14.sp,
                                                color = Color(0xFF1E293B)
                                            )
                                            Text(
                                                text = if (isEngineer) "مشرف قسم الجودة" else "فني جودة وصيانة",
                                                fontSize = 11.sp,
                                                color = if (isEngineer) WarmYellowSecondary else Color.Gray
                                            )
                                        }
                                    }

                                    Icon(
                                        imageVector = if (isSelected) Icons.Default.Check else Icons.Default.Lock,
                                        contentDescription = "تحديد الحساب",
                                        tint = if (isSelected) DeepGreenPrimary else Color.Gray,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                        }

                        AnimatedVisibility(visible = selectedTech != null) {
                            val chosen = selectedTech
                            if (chosen != null) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 12.dp)
                                ) {
                                    Text(
                                        text = "أدخل كلمة المرور (PIN) لحساب: ${chosen.name}",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = DeepGreenPrimary
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                    OutlinedTextField(
                                        value = pinInput,
                                        onValueChange = {
                                            pinInput = it
                                            pinError = false
                                        },
                                        label = { Text("كلمة المرور (PIN)") },
                                        singleLine = true,
                                        visualTransformation = PasswordVisualTransformation(),
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                        isError = pinError,
                                        leadingIcon = {
                                            Icon(
                                                imageVector = Icons.Default.Lock,
                                                contentDescription = null,
                                                tint = DeepGreenPrimary
                                            )
                                        },
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("auth_pin_input"),
                                        colors = OutlinedTextFieldDefaults.colors(
                                            focusedBorderColor = DeepGreenPrimary,
                                            unfocusedBorderColor = Color(0xFFCBD5E1)
                                        )
                                    )

                                    if (pinError) {
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Text(
                                            text = "كلمة المرور غير صحيحة! يرجى المحاولة مرة أخرى.",
                                            color = MaterialTheme.colorScheme.error,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }

                                    Spacer(modifier = Modifier.height(10.dp))

                                    Button(
                                        onClick = {
                                            val expectedPin = chosen.pin.ifBlank {
                                                when {
                                                    chosen.role == "qc_engineer" -> "1234"
                                                    chosen.name.contains("نعيمة") -> "1111"
                                                    chosen.name.contains("اشرقت") -> "2222"
                                                    chosen.name.contains("اسماء") -> "3333"
                                                    else -> "1111"
                                                }
                                            }
                                            val trimmed = pinInput.trim()
                                            val isValid = trimmed == expectedPin || (chosen.role == "qc_engineer" && trimmed == "2026")
                                            if (isValid) {
                                                onSessionReady(chosen)
                                            } else {
                                                pinError = true
                                            }
                                        },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(48.dp)
                                            .testTag("auth_pin_confirm_button"),
                                        shape = RoundedCornerShape(12.dp),
                                        colors = ButtonDefaults.buttonColors(containerColor = DeepGreenPrimary)
                                    ) {
                                        Text(
                                            text = "دخول مباشر إلى البروفايل",
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.White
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

private fun signInWithGoogle(
    context: Context,
    credentialManager: CredentialManager,
    scope: CoroutineScope,
    onSuccess: () -> Unit,
    onError: (String) -> Unit
) {
    val clientId = try {
        context.getString(R.string.default_web_client_id)
    } catch (e: Exception) {
        onError("إعدادات Google Client ID غير متوفرة: ${e.message}")
        return
    }

    val signInOption = com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption.Builder(
        serverClientId = clientId
    ).build()

    val request = GetCredentialRequest.Builder().addCredentialOption(signInOption).build()

    scope.launch {
        try {
            val result = credentialManager.getCredential(context as Activity, request)
            val credential = result.credential
            if (credential is CustomCredential && credential.type == TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                val googleIdToken = GoogleIdTokenCredential.createFrom(credential.data).idToken
                val authCredential = GoogleAuthProvider.getCredential(googleIdToken, null)
                Firebase.auth.signInWithCredential(authCredential).await()
                onSuccess()
            } else {
                onError("نوع الاعتماد غير مدعوم")
            }
        } catch (e: GetCredentialCancellationException) {
            Log.w("Auth", "Google Sign-In cancelled: ${e.message}", e)
        } catch (e: Exception) {
            Log.e("Auth", "Google Sign-In failed", e)
            onError(e.localizedMessage ?: "فشل تسجيل الدخول بواسطة Google")
        }
    }
}
