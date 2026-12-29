package com.example.data.model

data class ImbDefectItem(
    val id: String = "",
    val componentId: String = "",
    val componentName: String = "",
    val section: String = "",
    val channelType: String = "",
    val defectAction: String = "",
    val loggedBy: String = "",
    val loggedAt: String = "",
    val status: String = "قيد الإصلاح", // "قيد الإصلاح" or "تم الإصلاح"
    val repairedBy: String = "",
    val repairedAt: String = ""
) {
    fun isRepaired(): Boolean = status == "تم الإصلاح"

    fun toChecklistMap(): Map<String, Any> = mapOf(
        "stepName" to if (channelType.isNotBlank()) "$componentName [$channelType]" else componentName,
        "isDone" to isRepaired(),
        "notes" to defectAction,
        "isModifiedConfirmed" to isRepaired(),
        "id" to id,
        "componentId" to componentId,
        "componentName" to componentName,
        "section" to section,
        "channelType" to channelType,
        "defectAction" to defectAction,
        "loggedBy" to loggedBy,
        "loggedAt" to loggedAt,
        "status" to status,
        "repairedBy" to repairedBy,
        "repairedAt" to repairedAt
    )

    companion object {
        fun fromMap(map: Map<String, Any?>): ImbDefectItem? {
            val compId = map["componentId"] as? String ?: return null
            if (compId.isBlank()) return null
            val statusVal = (map["status"] as? String)?.takeIf { it.isNotBlank() }
                ?: if (map["isModifiedConfirmed"] as? Boolean == true) "تم الإصلاح" else "قيد الإصلاح"
            return ImbDefectItem(
                id = (map["id"] as? String)?.takeIf { it.isNotBlank() } ?: "${compId}_${map["loggedAt"] ?: ""}",
                componentId = compId,
                componentName = (map["componentName"] as? String)?.takeIf { it.isNotBlank() }
                    ?: (map["stepName"] as? String ?: compId),
                section = map["section"] as? String ?: "",
                channelType = map["channelType"] as? String ?: "",
                defectAction = (map["defectAction"] as? String)?.takeIf { it.isNotBlank() }
                    ?: (map["notes"] as? String ?: ""),
                loggedBy = map["loggedBy"] as? String ?: "",
                loggedAt = map["loggedAt"] as? String ?: "",
                status = statusVal,
                repairedBy = map["repairedBy"] as? String ?: "",
                repairedAt = map["repairedAt"] as? String ?: ""
            )
        }
    }
}
