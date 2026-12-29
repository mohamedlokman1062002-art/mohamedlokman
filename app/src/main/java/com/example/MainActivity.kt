package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.example.ui.theme.OnestechTheme
import java.io.ByteArrayInputStream

private const val LOCAL_APP_HOST = "onas-qc.local"
private const val LOCAL_APP_URL = "https://$LOCAL_APP_HOST/onas-qc/index.html"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#0B1120")),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#0F172A"))
        )

        setContent {
            OnestechTheme {
                StandaloneWebAppScreen()
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun StandaloneWebAppScreen() {
    val context = LocalContext.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var filePathCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    var pendingPermissionRequest by remember { mutableStateOf<PermissionRequest?>(null) }

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        val cb = filePathCallback
        filePathCallback = null
        cb?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
    }

    val mediaPermissionsLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val req = pendingPermissionRequest
        pendingPermissionRequest = null
        if (req != null) {
            val grantedResources = req.resources.filter { res ->
                when (res) {
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                        results[Manifest.permission.RECORD_AUDIO] == true ||
                            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                        results[Manifest.permission.CAMERA] == true ||
                            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                    else -> true
                }
            }.toTypedArray()

            if (grantedResources.isNotEmpty()) {
                req.grant(grantedResources)
            } else {
                req.deny()
            }
        }
    }

    BackHandler(enabled = true) {
        val wv = webViewRef
        if (wv != null) {
            wv.evaluateJavascript(
                "(function(){var c=document.querySelector('.pcb-viewport-card.open');if(c){c.classList.remove('open');return 'modal';}var m=document.querySelector('.modal-overlay.open');if(m){if(m.id==='qrScannerModal'&&window.App&&typeof App.closeQrScanner==='function'){App.closeQrScanner();}else{m.classList.remove('open');}return 'modal';}var ex=document.querySelector('.pcb-viewport-wrap.expanded');if(ex){ex.classList.remove('expanded');window.dispatchEvent(new Event('resize'));return 'modal';}return 'none';})();"
            ) { result ->
                if (result == "\"modal\"") return@evaluateJavascript
                if (wv.canGoBack()) {
                    wv.goBack()
                } else {
                    (context as? ComponentActivity)?.finish()
                }
            }
        } else {
            (context as? ComponentActivity)?.finish()
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            filePathCallback?.onReceiveValue(null)
            filePathCallback = null
            pendingPermissionRequest?.deny()
            pendingPermissionRequest = null
            webViewRef?.destroy()
            webViewRef = null
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0B1120))
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .testTag("standalone_qc_webview"),
            factory = { ctx ->
                try {
                    val webViewDir = File(ctx.applicationInfo.dataDir, "app_webview")
                    listOf("variations_seed", "variations_seed_new", "variations_stamp").forEach { name ->
                        val f = File(webViewDir, name)
                        if (f.exists() && f.length() == 0L) f.delete()
                    }
                } catch (_: Exception) {
                }
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(AndroidColor.parseColor("#0B1120"))
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        allowFileAccess = true
                        allowContentAccess = true
                        useWideViewPort = true
                        loadWithOverviewMode = true
                        mediaPlaybackRequiresUserGesture = false
                        mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    }

                    addJavascriptInterface(PdfBridge(ctx), "AndroidBridge")

                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): WebResourceResponse? {
                            val url = request?.url ?: return null
                            if (url.host == LOCAL_APP_HOST) {
                                val headers = mapOf("Access-Control-Allow-Origin" to "*")
                                val rawPath = (url.path ?: "/onas-qc/index.html").trim()
                                if (rawPath == "/favicon.ico") {
                                    return WebResourceResponse(
                                        "image/x-icon",
                                        "UTF-8",
                                        204,
                                        "No Content",
                                        headers,
                                        ByteArrayInputStream(ByteArray(0))
                                    )
                                }
                                val cleanPath = when {
                                    rawPath == "/onas-qc" || rawPath == "/onas-qc/" || rawPath == "/" -> "index.html"
                                    rawPath.startsWith("/onas-qc/") -> rawPath.removePrefix("/onas-qc/").ifBlank { "index.html" }
                                    else -> rawPath.removePrefix("/").ifBlank { "index.html" }
                                }
                                val assetRelPath = "onas_qc/$cleanPath"
                                return try {
                                    val stream = ctx.assets.open(assetRelPath)
                                    val mime = guessMimeType(cleanPath)
                                    WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
                                } catch (_: Exception) {
                                    WebResourceResponse(
                                        "text/plain",
                                        "UTF-8",
                                        404,
                                        "Not Found",
                                        headers,
                                        ByteArrayInputStream(ByteArray(0))
                                    )
                                }
                            }
                            return super.shouldInterceptRequest(view, request)
                        }

                        override fun onRenderProcessGone(
                            view: WebView?,
                            detail: RenderProcessGoneDetail?
                        ): Boolean {
                            if (view != null && view === webViewRef) {
                                view.loadUrl(LOCAL_APP_URL)
                                return true
                            }
                            return false
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onShowFileChooser(
                            webView: WebView?,
                            filePathCb: ValueCallback<Array<Uri>>?,
                            fileChooserParams: FileChooserParams?
                        ): Boolean {
                            filePathCallback?.onReceiveValue(null)
                            filePathCallback = filePathCb
                            val acceptTypes = fileChooserParams?.acceptTypes
                                ?.filter { it.isNotBlank() }
                                ?.toTypedArray()
                                ?: arrayOf("image/*", "*/*")
                            filePickerLauncher.launch(
                                if (acceptTypes.any { it.contains("image") }) arrayOf("image/*")
                                else arrayOf("*/*")
                            )
                            return true
                        }

                        override fun onPermissionRequest(request: PermissionRequest?) {
                            if (request == null) return
                            val missingPermissions = mutableListOf<String>()
                            if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                                ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                            ) {
                                missingPermissions.add(Manifest.permission.RECORD_AUDIO)
                            }
                            if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                                ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                            ) {
                                missingPermissions.add(Manifest.permission.CAMERA)
                            }

                            if (missingPermissions.isEmpty()) {
                                request.grant(request.resources)
                            } else {
                                pendingPermissionRequest?.deny()
                                pendingPermissionRequest = request
                                mediaPermissionsLauncher.launch(missingPermissions.toTypedArray())
                            }
                        }
                    }

                    loadUrl(LOCAL_APP_URL)
                    webViewRef = this
                }
            }
        )
    }
}

private fun guessMimeType(path: String): String {
    return when {
        path.endsWith(".html", ignoreCase = true) -> "text/html"
        path.endsWith(".js", ignoreCase = true) -> "application/javascript"
        path.endsWith(".css", ignoreCase = true) -> "text/css"
        path.endsWith(".json", ignoreCase = true) -> "application/json"
        path.endsWith(".png", ignoreCase = true) -> "image/png"
        path.endsWith(".jpg", ignoreCase = true) || path.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
        path.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
        else -> "application/octet-stream"
    }
}

private class PdfBridge(private val context: Context) {
    @JavascriptInterface
    fun saveAndSharePdf(base64Data: String, fileName: String) {
        saveAndShareFile(base64Data, fileName, "application/pdf")
    }

    @JavascriptInterface
    fun saveAndShareFile(base64Data: String, fileName: String, mimeType: String?) {
        try {
            val cleanBase64 = if (base64Data.contains(",")) base64Data.substringAfter(",") else base64Data
            val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
            val resolvedMime = mimeType?.takeIf { it.isNotBlank() } ?: "application/pdf"
            val defaultExt = if (resolvedMime.contains("csv", ignoreCase = true)) ".csv" else ".pdf"
            val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                .let {
                    if (it.endsWith(".pdf", ignoreCase = true) || it.endsWith(".csv", ignoreCase = true)) it
                    else "$it$defaultExt"
                }
            val outFile = File(context.cacheDir, safeName)
            FileOutputStream(outFile).use { it.write(bytes) }
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                outFile
            )
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = resolvedMime
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, safeName)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(shareIntent, "مشاركة / حفظ التقرير").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(chooser)
        } catch (_: Exception) {
        }
    }
}
