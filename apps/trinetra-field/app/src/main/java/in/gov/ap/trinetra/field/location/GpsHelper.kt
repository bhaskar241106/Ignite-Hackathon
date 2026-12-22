package `in`.gov.ap.trinetra.field.location

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import `in`.gov.ap.trinetra.field.model.GpsReading

object GpsHelper {
  @SuppressLint("MissingPermission")
  fun acquireLocation(
    context: Context,
    onResult: (Result<GpsReading>) -> Unit,
  ) {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    if (lm == null) {
      onResult(Result.failure(IllegalStateException("LocationManager unavailable")))
      return
    }

    val gpsEnabled = runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
    val netEnabled = runCatching { lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false)
    if (!gpsEnabled && !netEnabled) {
      onResult(Result.failure(IllegalStateException("GPS / Location is turned off on this device.")))
      return
    }

    // Check best recent cached fix first for immediate feedback, then request fresh fix
    val lastGps = if (gpsEnabled) runCatching { lm.getLastKnownLocation(LocationManager.GPS_PROVIDER) }.getOrNull() else null
    val lastNet = if (netEnabled) runCatching { lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER) }.getOrNull() else null
    val bestCached = listOfNotNull(lastGps, lastNet).maxByOrNull { it.time }

    var deliveredFresh = false
    val listener = object : LocationListener {
      override fun onLocationChanged(location: Location) {
        deliveredFresh = true
        lm.removeUpdates(this)
        onResult(
          Result.success(
            GpsReading(
              latitude = location.latitude,
              longitude = location.longitude,
              accuracyMeters = if (location.hasAccuracy()) location.accuracy else null,
              provider = location.provider ?: "gps",
              capturedAtEpochMs = System.currentTimeMillis(),
            ),
          ),
        )
      }

      @Deprecated("Deprecated in Java")
      override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    }

    if (gpsEnabled) {
      runCatching { lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0L, 0f, listener, Looper.getMainLooper()) }
    }
    if (netEnabled) {
      runCatching { lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0L, 0f, listener, Looper.getMainLooper()) }
    }

    if (bestCached != null && !deliveredFresh) {
      onResult(
        Result.success(
          GpsReading(
            latitude = bestCached.latitude,
            longitude = bestCached.longitude,
            accuracyMeters = if (bestCached.hasAccuracy()) bestCached.accuracy else null,
            provider = "${bestCached.provider ?: "cached"} (updating...)",
            capturedAtEpochMs = bestCached.time,
          ),
        ),
      )
    }
  }
}
