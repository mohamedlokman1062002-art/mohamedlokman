package com.example.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

@IgnoreExtraProperties
data class ShippedProduct(
    @DocumentId val id: String = "",
    val productId: String = "",
    val productName: String = "",
    val quantity: Int = 0,
    val projectName: String = "",
    val shippedDate: Timestamp? = null,
    val dayOfWeek: String = "",
    val technicianName: String = "",
    val userId: String = "",
    val notes: String = "",
    val photo: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)
