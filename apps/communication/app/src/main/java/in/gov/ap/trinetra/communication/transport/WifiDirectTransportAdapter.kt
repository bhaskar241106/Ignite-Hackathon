package `in`.gov.ap.trinetra.communication.transport

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pDevice
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import androidx.core.content.ContextCompat

data class WifiDirectState(
  val hardwareSupported: Boolean,
  val permissionGranted: Boolean,
  val isDiscovering: Boolean = false,
  val discoveredPeers: List<WifiP2pDevice> = emptyList(),
  val groupOwnerAddress: String? = null,
  val statusMessage: String = "Idle",
)

/**
 * Android Wi-Fi Direct (WifiP2pManager) adapter.
 * Explicitly checks hardware support and Android 13+ NEARBY_WIFI_DEVICES / FINE_LOCATION permissions.
 */
class WifiDirectTransportAdapter(private val context: Context) {
  private val manager: WifiP2pManager? =
    context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager
  private val channel: WifiP2pManager.Channel? =
    manager?.initialize(context, context.mainLooper, null)

  fun isHardwareSupported(): Boolean =
    context.packageManager.hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT) &&
      manager != null &&
      channel != null

  fun hasRequiredPermissions(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ContextCompat.checkSelfPermission(context, Manifest.permission.NEARBY_WIFI_DEVICES) ==
        PackageManager.PERMISSION_GRANTED
    } else {
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
    }
  }

  @SuppressLint("MissingPermission")
  fun discoverPeers(onResult: (Boolean, String) -> Unit) {
    if (!isHardwareSupported()) {
      onResult(false, "Wi-Fi Direct hardware/service unsupported on this device.")
      return
    }
    if (!hasRequiredPermissions()) {
      onResult(false, "Wi-Fi Direct permission not granted.")
      return
    }
    manager?.discoverPeers(
      channel,
      object : WifiP2pManager.ActionListener {
        override fun onSuccess() = onResult(true, "Peer discovery started.")
        override fun onFailure(reason: Int) = onResult(false, "Peer discovery failed (code=$reason).")
      },
    )
  }

  @SuppressLint("MissingPermission")
  fun connectToPeer(deviceAddress: String, onResult: (Boolean, String) -> Unit) {
    if (!isHardwareSupported() || !hasRequiredPermissions()) {
      onResult(false, "Wi-Fi Direct unavailable or permission missing.")
      return
    }
    val config = WifiP2pConfig().apply { this.deviceAddress = deviceAddress }
    manager?.connect(
      channel,
      config,
      object : WifiP2pManager.ActionListener {
        override fun onSuccess() = onResult(true, "Connection initiated to $deviceAddress.")
        override fun onFailure(reason: Int) = onResult(false, "Connection failed (code=$reason).")
      },
    )
  }
}
