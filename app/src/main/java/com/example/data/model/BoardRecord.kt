package com.example.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

@IgnoreExtraProperties
data class BoardRecord(
    @DocumentId val id: String = "",
    val productId: String = "",
    val productName: String = "",
    val boardSerial: String = "",
    val projectId: String = "",
    val projectName: String = "",
    val inspectionStatus: String = "جاري الفحص", // "جاري الفحص" أو "تم الفحص"
    val entryTime: Timestamp? = null,
    val modifiedTime: Timestamp? = null,
    val exitTime: Timestamp? = null,
    val checklist: List<Map<String, Any>> = emptyList(),
    val tags: List<String> = emptyList(),
    val generalNotes: String = "",
    val photos: List<String> = emptyList(),
    val voiceNotes: List<String> = emptyList(),
    val isCompleted: Boolean = false,
    val technicianName: String = "",
    val technicianId: String = "",
    val userId: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)
