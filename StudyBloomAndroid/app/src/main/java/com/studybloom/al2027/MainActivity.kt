package com.studybloom.al2027

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.Settings
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var prefs: SchedulePreferences
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingBackupContent: String? = null
    private var pendingNavTarget: String? = null
    private var pageLoaded = false

    private val notifPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) {
            Toast.makeText(this, "Alarms & Notifications සඳහා Notification permission අවශ්‍යයි.", Toast.LENGTH_LONG).show()
        }
        AlarmScheduler.rescheduleAll(this)
        notifyWebStatusChanged()
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cb = fileUploadCallback
        fileUploadCallback = null
        if (cb == null) return@registerForActivityResult
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val uri = result.data?.data
            cb.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        } else {
            cb.onReceiveValue(null)
        }
    }

    private val backupSaveLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val content = pendingBackupContent
        pendingBackupContent = null
        if (result.resultCode == Activity.RESULT_OK && content != null) {
            val uri = result.data?.data ?: return@registerForActivityResult
            try {
                contentResolver.openOutputStream(uri)?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
                Toast.makeText(this, "Backup ගොනුව සුරැකුවා ✅", Toast.LENGTH_SHORT).show()
            } catch (_: Exception) {
                Toast.makeText(this, "Backup සුරැකීමේදී ගැටලුවක්.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = SchedulePreferences(this)
        NotificationChannels.ensureAll(this)
        setContentView(R.layout.activity_main)
        applySystemBars(prefs.darkMode)

        webView = findViewById(R.id.studyBloomWebView)
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString StudyBloomAndroid/${BuildConfig.VERSION_NAME}"
        }

        webView.addJavascriptInterface(WebAppBridge(this, prefs), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url
                if (url.host == "appassets.androidplatform.net") {
                    if (url.path?.endsWith(".pdf", ignoreCase = true) == true) {
                        openExternal(url)
                        return true
                    }
                    return false
                }
                openExternal(url)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                pageLoaded = true
                dispatchPendingNav()
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        pendingNavTarget = intent?.getStringExtra(EXTRA_TARGET_ROUTE)
        webView.loadUrl(START_URL)

        // Ensure alarms are always armed & synced from Firebase Firestore
        AlarmScheduler.rescheduleAll(this)
        FirestoreSyncManager.schedulePeriodicBackgroundSync(this)
        FirestoreSyncManager.syncNowAsync(this) { updated ->
            if (updated) runOnUiThread { if (pageLoaded) notifyWebStatusChanged() }
        }
        requestNotificationPermissionIfNeeded()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingNavTarget = intent.getStringExtra(EXTRA_TARGET_ROUTE)
        if (pageLoaded) dispatchPendingNav()
    }

    override fun onResume() {
        super.onResume()
        AlarmScheduler.rescheduleAll(this)
        FirestoreSyncManager.syncNowAsync(this) { updated ->
            if (updated) runOnUiThread { if (pageLoaded) notifyWebStatusChanged() }
        }
        if (pageLoaded) notifyWebStatusChanged()
    }

    private fun dispatchPendingNav() {
        val target = pendingNavTarget ?: return
        pendingNavTarget = null
        val quoted = JSONObject.quote(target)
        webView.evaluateJavascript("window.onAndroidNavigate && window.onAndroidNavigate($quoted);", null)
    }

    fun notifyWebStatusChanged() {
        webView.evaluateJavascript("window.onAndroidStatusChanged && window.onAndroidStatusChanged();", null)
    }

    fun deliverHttpResult(reqId: String, status: Int, body: String) {
        val qId = JSONObject.quote(reqId)
        val qBody = JSONObject.quote(body)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__onAndroidHttpDone && window.__onAndroidHttpDone($qId, $status, $qBody);",
                null
            )
        }
    }

    private fun openExternal(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            })
        } catch (_: Exception) {
            Toast.makeText(this, "මෙම link එක open කරන්න app එකක් නැහැ.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    fun requestNotifPermissionFromUi() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            }
            startActivity(intent)
        }
    }

    fun requestExactAlarmPermissionFromUi() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:$packageName")
                })
            } catch (_: Exception) {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            }
        } else {
            Toast.makeText(this, "Exact Alarm දැනටමත් සක්‍රියයි ✅", Toast.LENGTH_SHORT).show()
        }
    }

    @SuppressLint("BatteryLife")
    fun requestBatteryOptimizationFromUi() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        if (pm.isIgnoringBatteryOptimizations(packageName)) {
            Toast.makeText(this, "Unrestricted Battery දැනටමත් සක්‍රියයි ✅", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:$packageName")
            })
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    fun applySystemBars(dark: Boolean) {
        val bg = if (dark) Color.parseColor("#171724") else Color.parseColor("#FAF9FD")
        window.statusBarColor = bg
        window.navigationBarColor = bg
        val ctrl = WindowCompat.getInsetsController(window, window.decorView)
        ctrl.isAppearanceLightStatusBars = !dark
        ctrl.isAppearanceLightNavigationBars = !dark
    }

    fun startBackupSave(fileName: String, content: String) {
        pendingBackupContent = content
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/json"
            putExtra(Intent.EXTRA_TITLE, fileName)
        }
        backupSaveLauncher.launch(intent)
    }

    fun printWebView() {
        val pm = getSystemService(Context.PRINT_SERVICE) as PrintManager
        val adapter = webView.createPrintDocumentAdapter("StudyBloom-AL-2027")
        pm.print("StudyBloom A/L 2027", adapter, PrintAttributes.Builder().build())
    }

    companion object {
        const val START_URL = "https://appassets.androidplatform.net/assets/www/index.html"
        const val EXTRA_TARGET_ROUTE = "target_route"
    }
}
