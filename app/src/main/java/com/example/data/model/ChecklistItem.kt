package com.example.data.model

import com.google.firebase.firestore.IgnoreExtraProperties

@IgnoreExtraProperties
data class ChecklistItem(
    val stepName: String = "",
    val isDone: Boolean = false,
    val notes: String = "",
    val isModifiedConfirmed: Boolean = false
) {
    fun toMap(): Map<String, Any> {
        return mapOf(
            "stepName" to stepName,
            "isDone" to isDone,
            "notes" to notes,
            "isModifiedConfirmed" to isModifiedConfirmed
        )
    }

    companion object {
        fun fromMap(map: Map<String, Any?>): ChecklistItem {
            return ChecklistItem(
                stepName = map["stepName"] as? String ?: "",
                isDone = map["isDone"] as? Boolean ?: false,
                notes = map["notes"] as? String ?: "",
                isModifiedConfirmed = map["isModifiedConfirmed"] as? Boolean ?: false
            )
        }
    }
}
