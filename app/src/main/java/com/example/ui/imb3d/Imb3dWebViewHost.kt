package com.example.ui.imb3d

import android.annotation.SuppressLint
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import com.example.data.model.ImbDefectItem
import org.json.JSONArray
import org.json.JSONObject

class Imb3dController {
    internal var webView: WebView? = null

    fun focusComponent(componentId: String) {
        val safe = JSONObject.quote(componentId)
        webView?.post {
            webView?.evaluateJavascript("if(window.focusComponent) window.focusComponent($safe);", null)
        }
    }

    fun setBoardModel(modelName: String) {
        val safe = JSONObject.quote(modelName)
        webView?.post {
            webView?.evaluateJavascript("if(window.setBoardModel) window.setBoardModel($safe);", null)
        }
    }

    fun buildFromPhoto(dataUrl: String, side: String = "top") {
        val safeUrl = JSONObject.quote(dataUrl)
        val safeSide = JSONObject.quote(side)
        webView?.post {
            webView?.evaluateJavascript("if(window.buildFromPhoto) window.buildFromPhoto($safeUrl, $safeSide);", null)
        }
    }

    fun clearScannedParts() {
        webView?.post {
            webView?.evaluateJavascript("if(window.clearScannedParts) window.clearScannedParts();", null)
        }
    }
}

@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
@Composable
fun Imb3dWebViewHost(
    mode: String, // "inspection" or "maintenance"
    defects: List<ImbDefectItem>,
    boardModel: String = "IMB-142",
    controller: Imb3dController = remember { Imb3dController() },
    onDefectSelected: (
        componentId: String,
        componentName: String,
        section: String,
        channelType: String,
        defectAction: String
    ) -> Unit = { _, _, _, _, _ -> },
    onDefectRepaired: (defectId: String) -> Unit = {},
    onPhotoBuilt: (addedCount: Int) -> Unit = {},
    modifier: Modifier = Modifier
) {
    val currentOnSelected by rememberUpdatedState(onDefectSelected)
    val currentOnRepaired by rememberUpdatedState(onDefectRepaired)
    val currentOnPhotoBuilt by rememberUpdatedState(onPhotoBuilt)
    val currentMode by rememberUpdatedState(mode)
    val currentDefects by rememberUpdatedState(defects)
    val currentBoardModel by rememberUpdatedState(boardModel)

    var filePathCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback != null) {
            callback.onReceiveValue(if (uri != null) arrayOf(uri) else emptyArray())
        }
    }

    var isPageLoaded by remember { mutableStateOf(false) }

    val defectsJson = remember(defects) {
        val arr = JSONArray()
        defects.forEach { d ->
            val obj = JSONObject()
            obj.put("id", d.id)
            obj.put("componentId", d.componentId)
            obj.put("componentName", d.componentName)
            obj.put("section", d.section)
            obj.put("channelType", d.channelType)
            obj.put("defectAction", d.defectAction)
            obj.put("loggedBy", d.loggedBy)
            obj.put("loggedAt", d.loggedAt)
            obj.put("status", d.status)
            obj.put("repairedBy", d.repairedBy)
            obj.put("repairedAt", d.repairedAt)
            arr.put(obj)
        }
        arr.toString()
    }

    LaunchedEffect(isPageLoaded, mode, defectsJson, boardModel) {
        if (isPageLoaded) {
            val m = JSONObject.quote(mode)
            val d = JSONObject.quote(defectsJson)
            val bm = JSONObject.quote(boardModel)
            controller.webView?.evaluateJavascript(
                "if(window.syncImbState) window.syncImbState($m, $d); if(window.setBoardModel) window.setBoardModel($bm);",
                null
            )
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            controller.webView?.destroy()
            controller.webView = null
        }
    }

    AndroidView(
        modifier = modifier.testTag("imb3d_webview"),
        factory = { ctx ->
            WebView(ctx).apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
                setLayerType(View.LAYER_TYPE_HARDWARE, null)
                setBackgroundColor(android.graphics.Color.parseColor("#0B1220"))

                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    allowFileAccess = true
                    @Suppress("DEPRECATION")
                    allowFileAccessFromFileURLs = true
                    @Suppress("DEPRECATION")
                    allowUniversalAccessFromFileURLs = true
                    cacheMode = WebSettings.LOAD_DEFAULT
                    useWideViewPort = true
                    loadWithOverviewMode = true
                }

                // Prevent parent scroll/swipe containers from stealing 3D orbit gestures
                setOnTouchListener { v, event ->
                    when (event.actionMasked) {
                        MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                            v.parent?.requestDisallowInterceptTouchEvent(true)
                        }
                        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                            v.parent?.requestDisallowInterceptTouchEvent(false)
                        }
                    }
                    false
                }

                val mainHandler = Handler(Looper.getMainLooper())
                addJavascriptInterface(object {
                    @JavascriptInterface
                    fun onDefectLogged(payloadJson: String) {
                        mainHandler.post {
                            try {
                                val obj = JSONObject(payloadJson)
                                currentOnSelected(
                                    obj.optString("componentId"),
                                    obj.optString("componentName"),
                                    obj.optString("section"),
                                    obj.optString("channelType"),
                                    obj.optString("defectAction")
                                )
                            } catch (_: Exception) {}
                        }
                    }

                    @JavascriptInterface
                    fun onDefectRepaired(defectId: String) {
                        mainHandler.post {
                            currentOnRepaired(defectId)
                        }
                    }

                    @JavascriptInterface
                    fun onPhotoBuilt(addedCount: Int) {
                        mainHandler.post {
                            currentOnPhotoBuilt(addedCount)
                        }
                    }
                }, "AndroidBridge")

                webChromeClient = object : WebChromeClient() {
                    override fun onShowFileChooser(
                        webView: WebView?,
                        callback: ValueCallback<Array<Uri>>?,
                        fileChooserParams: FileChooserParams?
                    ): Boolean {
                        filePathCallback?.onReceiveValue(emptyArray())
                        filePathCallback = callback
                        photoPickerLauncher.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                        )
                        return true
                    }
                }

                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView?, url: String?) {
                        isPageLoaded = true
                        val initialArr = JSONArray().apply {
                            currentDefects.forEach { d ->
                                put(JSONObject().apply {
                                    put("id", d.id)
                                    put("componentId", d.componentId)
                                    put("componentName", d.componentName)
                                    put("section", d.section)
                                    put("channelType", d.channelType)
                                    put("defectAction", d.defectAction)
                                    put("loggedBy", d.loggedBy)
                                    put("loggedAt", d.loggedAt)
                                    put("status", d.status)
                                    put("repairedBy", d.repairedBy)
                                    put("repairedAt", d.repairedAt)
                                })
                            }
                        }
                        val m = JSONObject.quote(currentMode)
                        val d = JSONObject.quote(initialArr.toString())
                        val bm = JSONObject.quote(currentBoardModel)
                        view?.evaluateJavascript(
                            "if(window.syncImbState) window.syncImbState($m, $d); if(window.setBoardModel) window.setBoardModel($bm);",
                            null
                        )
                    }
                }

                controller.webView = this
                loadUrl("file:///android_asset/imb_3d_pcb.html")
            }
        }
    )
}
