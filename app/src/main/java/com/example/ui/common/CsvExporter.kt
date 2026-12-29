package com.example.ui.common

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.example.data.model.BoardRecord
import com.example.data.model.ChecklistItem
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStreamWriter
import java.nio.charset.StandardCharsets
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object CsvExporter {

    fun exportRecordsToCsv(context: Context, records: List<BoardRecord>, productName: String? = null) {
        val dateFormat = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault())
        val fileDateFormat = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault())
        val fileName = "Onestech_QC_${productName ?: "All"}_${fileDateFormat.format(Date())}.csv"

        val file = File(context.cacheDir, fileName)
        FileOutputStream(file).use { fos ->
            // Write UTF-8 BOM so Microsoft Excel correctly renders Arabic text
            fos.write(byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()))
            OutputStreamWriter(fos, StandardCharsets.UTF_8).use { writer ->
                // Header row
                writer.append("رقم البوردة (Serial),المنتج,الفني,الحالة,تاريخ الدخول,تاريخ الخروج,خطوات الفحص,وسوم المشاكل,ملاحظات عامة,عدد الصور\n")

                for (record in records) {
                    val statusStr = if (record.isCompleted) "مكتمل بنجاح" else "قيد الفحص / تعديل"
                    val entryStr = record.entryTime?.toDate()?.let { dateFormat.format(it) } ?: ""
                    val exitStr = record.exitTime?.toDate()?.let { dateFormat.format(it) } ?: ""

                    val stepsSummary = record.checklist.joinToString(" | ") { map ->
                        val item = ChecklistItem.fromMap(map)
                        val done = if (item.isDone) "تم" else "لم يتم"
                        val notes = if (item.notes.isNotBlank()) " (${item.notes})" else ""
                        "${item.stepName}: $done$notes"
                    }

                    val tagsStr = record.tags.joinToString(" - ")

                    fun escapeCsv(text: String): String {
                        val escaped = text.replace("\"", "\"\"")
                        return if (escaped.contains(",") || escaped.contains("\n") || escaped.contains("\"")) {
                            "\"$escaped\""
                        } else {
                            escaped
                        }
                    }

                    writer.append("${escapeCsv(record.boardSerial)},")
                    writer.append("${escapeCsv(record.productName)},")
                    writer.append("${escapeCsv(record.technicianName)},")
                    writer.append("${escapeCsv(statusStr)},")
                    writer.append("${escapeCsv(entryStr)},")
                    writer.append("${escapeCsv(exitStr)},")
                    writer.append("${escapeCsv(stepsSummary)},")
                    writer.append("${escapeCsv(tagsStr)},")
                    writer.append("${escapeCsv(record.generalNotes)},")
                    writer.append("${record.photos.size}\n")
                }
            }
        }

        // Launch Share Intent
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, "تقرير مراقبة الجودة - ONESTECH QC")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(shareIntent, "مشاركة تقرير الجودة (Excel / CSV)")
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(chooser)
    }
}
