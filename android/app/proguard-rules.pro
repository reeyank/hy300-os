# Keep the JS bridge: methods are called reflectively by WebView.
-keepclassmembers class app.hy300.os.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
