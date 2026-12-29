package com.example.ui.common

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.InputStream

object PhotoUtils {

    /**
     * Compresses a Bitmap into a Base64 string for direct cloud sync and storage in Firestore.
     */
    fun bitmapToBase64(bitmap: Bitmap, quality: Int = 80): String {
        val outputStream = ByteArrayOutputStream()
        // Resize if too large to conserve storage and bandwidth
        val maxDim = 1024
        val scale = if (bitmap.width > maxDim || bitmap.height > maxDim) {
            val maxOriginal = maxOf(bitmap.width, bitmap.height)
            maxDim.toFloat() / maxOriginal
        } else {
            1.0f
        }

        val targetBitmap = if (scale < 1.0f) {
            Bitmap.createScaledBitmap(
                bitmap,
                (bitmap.width * scale).toInt(),
                (bitmap.height * scale).toInt(),
                true
            )
        } else {
            bitmap
        }

        targetBitmap.compress(Bitmap.CompressFormat.JPEG, quality, outputStream)
        val byteArray = outputStream.toByteArray()
        return "data:image/jpeg;base64," + Base64.encodeToString(byteArray, Base64.NO_WRAP)
    }

    /**
     * Converts an image Uri from the gallery into a compressed Base64 string.
     */
    fun uriToBase64(context: Context, uri: Uri): String? {
        return try {
            val inputStream: InputStream? = context.contentResolver.openInputStream(uri)
            val bitmap = BitmapFactory.decodeStream(inputStream)
            inputStream?.close()
            if (bitmap != null) {
                bitmapToBase64(bitmap)
            } else {
                null
            }
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Decodes a Base64 string into an Android Bitmap.
     */
    fun base64ToBitmap(base64Str: String): Bitmap? {
        return try {
            val pureBase64 = if (base64Str.startsWith("data:image")) {
                base64Str.substringAfter(",")
            } else {
                base64Str
            }
            val decodedBytes = Base64.decode(pureBase64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(decodedBytes, 0, decodedBytes.size)
        } catch (e: Exception) {
            null
        }
    }
}
