package `in`.gov.ap.trinetra.communication

import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import `in`.gov.ap.trinetra.communication.data.CommunicationDatabase
import `in`.gov.ap.trinetra.communication.transport.SmsTransportAdapter
import `in`.gov.ap.trinetra.communication.transport.WifiDirectTransportAdapter
import `in`.gov.ap.trinetra.communication.ui.CommunicationApp

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val db = CommunicationDatabase.get(this)
    val smsAdapter = SmsTransportAdapter(this)
    val wifiDirectAdapter = WifiDirectTransportAdapter(this)
    val deviceId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID) ?: "android-device"

    val cm = getSystemService(ConnectivityManager::class.java)
    val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
    val hasInternet = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true &&
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)

    setContent {
      MaterialTheme(colorScheme = darkColorScheme()) {
        CommunicationApp(
          dao = db.dao(),
          deviceId = deviceId,
          internetAvailable = hasInternet,
          smsPermitted = smsAdapter.hasSmsPermissions(),
          wifiDirectSupported = wifiDirectAdapter.isHardwareSupported(),
          onSendSmsFallback = { phone, env ->
            smsAdapter.sendCompactEnvelope(phone, env).statusNote
          },
          onDiscoverPeers = {
            wifiDirectAdapter.discoverPeers { _, _ -> }
          },
        )
      }
    }
  }
}
