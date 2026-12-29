package com.example.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

@IgnoreExtraProperties
data class DailyWorkLog(
    @DocumentId val id: String = "",
    val actionType: String = "", // "تسجيل فحص جديد", "تعديل فحص", "تأكيد تعديل", "تسليم بوردة", "إعادة إدخال بوردة"
    val boardSerial: String = "",
    val productName: String = "",
    val projectName: String = "",
    val technicianName: String = "",
    val details: String = "",
    val stageName: String = "",
    val dateKey: String = "", // e.g. "2026-10-29"
    @ServerTimestamp val timestamp: Timestamp? = null
)
