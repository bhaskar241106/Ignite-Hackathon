package `in`.gov.ap.trinetra.field.ui

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import `in`.gov.ap.trinetra.field.cloud.SupabaseUploader
import `in`.gov.ap.trinetra.field.data.IncidentStore
import `in`.gov.ap.trinetra.field.location.GpsHelper
import `in`.gov.ap.trinetra.field.model.GpsReading
import `in`.gov.ap.trinetra.field.model.IncidentReport
import `in`.gov.ap.trinetra.field.sms.SmsGatewayCodec
import kotlinx.coroutines.launch
import `in`.gov.ap.trinetra.field.ui.theme.FieldSection
import `in`.gov.ap.trinetra.field.ui.theme.SectionDivider
import `in`.gov.ap.trinetra.field.ui.theme.TrinetraIcons
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gBadge
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gButton
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gColors
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gOutlinedButton
import java.io.File
import java.util.Locale
import java.util.UUID

private val CATEGORIES = listOf("Flood", "Road Blockage", "Bridge Damage", "Building Damage", "Medical / Rescue", "Other")
private val SEVERITIES = listOf("Critical", "High", "Medium", "Low")

@Composable
fun FieldCaptureScreen(
  store: IncidentStore,
  uploader: SupabaseUploader,
  officerName: String,
  onOfficerNameChange: (String) -> Unit,
  onSaved: (IncidentReport) -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var gpsReading by remember { mutableStateOf<GpsReading?>(null) }
  var gpsLocked by remember { mutableStateOf(false) }
  var gpsStatus by remember { mutableStateOf("Waiting for GPS lock") }
  var manualLat by remember { mutableStateOf("") }
  var manualLon by remember { mutableStateOf("") }
  var showManualCoords by remember { mutableStateOf(false) }

  var title by remember { mutableStateOf("") }
  var category by remember { mutableStateOf(CATEGORIES.first()) }
  var severity by remember { mutableStateOf("High") }
  var description by remember { mutableStateOf("") }
  var photoPaths by remember { mutableStateOf<List<String>>(emptyList()) }
  var pendingCameraFile by remember { mutableStateOf<File?>(null) }
  var statusBanner by remember { mutableStateOf<String?>(null) }
  var isErrorBanner by remember { mutableStateOf(false) }

  val fetchGps = {
    gpsStatus = "Acquiring GPS fix..."
    GpsHelper.acquireLocation(context) { res ->
      res.onSuccess { reading ->
        gpsReading = reading
        gpsLocked = true
        manualLat = String.format(Locale.US, "%.6f", reading.latitude)
        manualLon = String.format(Locale.US, "%.6f", reading.longitude)
        val acc = reading.accuracyMeters?.let { " • ±${it.toInt()}m" } ?: ""
        gpsStatus = "${reading.provider.uppercase(Locale.US)}$acc"
      }.onFailure { err ->
        gpsLocked = false
        gpsStatus = err.message ?: "GPS unavailable"
      }
    }
  }

  val locationPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestMultiplePermissions(),
  ) { perms ->
    val granted = perms[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
      perms[Manifest.permission.ACCESS_COARSE_LOCATION] == true
    if (granted) fetchGps() else gpsStatus = "Location permission denied"
  }

  val cameraLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.TakePicture(),
  ) { success ->
    val file = pendingCameraFile
    if (success && file != null && file.exists() && file.length() > 0L) {
      photoPaths = photoPaths + file.absolutePath
    }
    pendingCameraFile = null
  }

  val cameraPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (granted) {
      val file = store.createTempPhotoFile()
      pendingCameraFile = file
      val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
      cameraLauncher.launch(uri)
    } else {
      isErrorBanner = true
      statusBanner = "Camera permission denied."
    }
  }

  val galleryLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.GetMultipleContents(),
  ) { uris ->
    val added = uris.mapNotNull { store.copyUriToPhotoFile(it)?.absolutePath }
    if (added.isNotEmpty()) {
      photoPaths = photoPaths + added
    }
  }

  var pendingSmsReport by remember { mutableStateOf<IncidentReport?>(null) }
  val smsPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    val rpt = pendingSmsReport
    pendingSmsReport = null
    if (granted && rpt != null) {
      SmsGatewayCodec.sendSmsReport(context, rpt)
        .onSuccess { msg ->
          isErrorBanner = false
          statusBanner = msg
        }
        .onFailure { err ->
          isErrorBanner = true
          statusBanner = err.message ?: "SMS failed"
        }
    } else if (!granted) {
      isErrorBanner = true
      statusBanner = "SEND_SMS permission denied."
    }
  }

  fun buildDraftReport(): IncidentReport? {
    val lat = manualLat.toDoubleOrNull()
    val lon = manualLon.toDoubleOrNull()
    if (lat == null || lon == null) {
      isErrorBanner = true
      statusBanner = "Please get GPS coordinates or enter Latitude & Longitude."
      return null
    }
    if (title.isBlank() && description.isBlank()) {
      isErrorBanner = true
      statusBanner = "Please enter an incident title or situation notes."
      return null
    }
    return IncidentReport(
      id = "INC-${UUID.randomUUID().toString().take(8).uppercase()}",
      officerName = officerName.ifBlank { "Field Officer" },
      title = title.ifBlank { "$category Report" },
      category = category,
      severity = severity,
      description = description.trim(),
      latitude = lat,
      longitude = lon,
      accuracyMeters = gpsReading?.accuracyMeters,
      gpsProvider = gpsReading?.provider ?: "manual",
      photoPaths = photoPaths,
    )
  }

  LaunchedEffect(Unit) {
    val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    if (hasFine) fetchGps()
  }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(Ux4gColors.Background)
      .verticalScroll(rememberScrollState()),
  ) {
    // 1. Location Section
    FieldSection {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          Icon(
            imageVector = TrinetraIcons.MyLocation,
            contentDescription = null,
            tint = if (gpsLocked) Ux4gColors.Success else Ux4gColors.Primary,
            modifier = Modifier.size(20.dp),
          )
          Column {
            Text("Incident Location", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ux4gColors.TextPrimary)
            Text(gpsStatus, fontSize = 12.sp, color = Ux4gColors.TextMuted)
          }
        }
        Ux4gBadge(
          text = if (gpsLocked) "LOCKED" else "NO FIX",
          textColor = if (gpsLocked) Ux4gColors.Success else Ux4gColors.Warning,
          bgColor = if (gpsLocked) Ux4gColors.SuccessBg else Ux4gColors.WarningBg,
        )
      }

      if (manualLat.isNotBlank() && manualLon.isNotBlank() && !showManualCoords) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(Ux4gColors.SurfaceMuted)
            .border(1.dp, Ux4gColors.Border, RoundedCornerShape(8.dp))
            .padding(horizontal = 12.dp, vertical = 8.dp),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Text(
            text = "$manualLat, $manualLon",
            fontSize = 15.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.SemiBold,
            color = Ux4gColors.TextPrimary,
          )
          TextButton(onClick = { showManualCoords = true }) {
            Text("Edit", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
          }
        }
      } else {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
          OutlinedTextField(
            value = manualLat,
            onValueChange = { manualLat = it },
            label = { Text("Latitude") },
            singleLine = true,
            modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
            value = manualLon,
            onValueChange = { manualLon = it },
            label = { Text("Longitude") },
            singleLine = true,
            modifier = Modifier.weight(1f),
          )
        }
      }

      Ux4gOutlinedButton(
        label = if (gpsLocked) "Refresh GPS Coordinates" else "Get Current GPS Location",
        icon = TrinetraIcons.MyLocation,
        onClick = {
          val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
          if (hasFine) fetchGps() else locationPermLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
        },
        modifier = Modifier.fillMaxWidth(),
      )
    }

    SectionDivider()

    // 2. Scene Photos Section
    FieldSection {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text("Scene Evidence Photos", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ux4gColors.TextPrimary)
        Text("${photoPaths.size} attached", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Ux4gColors.TextMuted)
      }

      Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        Ux4gButton(
          label = "Take Photo",
          icon = TrinetraIcons.Camera,
          onClick = {
            val hasCam = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
            if (hasCam) {
              val file = store.createTempPhotoFile()
              pendingCameraFile = file
              val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
              cameraLauncher.launch(uri)
            } else {
              cameraPermLauncher.launch(Manifest.permission.CAMERA)
            }
          },
          modifier = Modifier.weight(1f),
        )
        Ux4gOutlinedButton(
          label = "Gallery",
          icon = TrinetraIcons.PhotoLibrary,
          onClick = { galleryLauncher.launch("image/*") },
          modifier = Modifier.weight(1f),
        )
      }

      if (photoPaths.isNotEmpty()) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          photoPaths.forEach { path ->
            val bmp = remember(path) { BitmapFactory.decodeFile(path)?.asImageBitmap() }
            if (bmp != null) {
              Image(
                bitmap = bmp,
                contentDescription = "Captured photo",
                contentScale = ContentScale.Crop,
                modifier = Modifier
                  .size(84.dp)
                  .clip(RoundedCornerShape(8.dp))
                  .border(1.dp, Ux4gColors.Border, RoundedCornerShape(8.dp)),
              )
            }
          }
        }
      }
    }

    SectionDivider()

    // 3. Incident Details & Notes
    FieldSection {
      Text("Incident Report", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ux4gColors.TextPrimary)

      OutlinedTextField(
        value = officerName,
        onValueChange = onOfficerNameChange,
        label = { Text("Officer Name / Badge ID") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
      )

      OutlinedTextField(
        value = title,
        onValueChange = { title = it },
        label = { Text("Short Title (e.g. Road Submerged)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
      )

      Text("Type", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ux4gColors.TextSecondary)
      Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        CATEGORIES.forEach { cat ->
          FilterChip(
            selected = category == cat,
            onClick = { category = cat },
            shape = RoundedCornerShape(8.dp),
            label = { Text(cat, fontSize = 12.sp) },
            colors = FilterChipDefaults.filterChipColors(
              selectedContainerColor = Ux4gColors.PrimaryTint,
              selectedLabelColor = Ux4gColors.Primary,
            ),
          )
        }
      }

      Text("Priority", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ux4gColors.TextSecondary)
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        SEVERITIES.forEach { sev ->
          FilterChip(
            selected = severity == sev,
            onClick = { severity = sev },
            shape = RoundedCornerShape(8.dp),
            label = { Text(sev, fontSize = 12.sp) },
            colors = FilterChipDefaults.filterChipColors(
              selectedContainerColor = Ux4gColors.PrimaryTint,
              selectedLabelColor = Ux4gColors.Primary,
            ),
          )
        }
      }

      OutlinedTextField(
        value = description,
        onValueChange = { description = it },
        label = { Text("Situation Notes (What happened?)") },
        minLines = 3,
        modifier = Modifier.fillMaxWidth(),
      )

      if (statusBanner != null) {
        Box(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(if (isErrorBanner) Ux4gColors.DangerBg else Ux4gColors.SuccessBg)
            .padding(12.dp),
        ) {
          Text(
            text = statusBanner!!,
            color = if (isErrorBanner) Ux4gColors.Danger else Ux4gColors.Success,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
          )
        }
      }

      // Mode 1: Online Direct Upload
      Ux4gButton(
        label = "Send Online to Website (Mode 1)",
        icon = TrinetraIcons.Send,
        onClick = {
          val report = buildDraftReport() ?: return@Ux4gButton
          onSaved(report)
          isErrorBanner = false
          statusBanner = "Uploading ${report.id} + ${report.photoPaths.size} photo(s)..."
          scope.launch {
            uploader.uploadIncidentReport(report)
              .onSuccess { msg ->
                title = ""
                description = ""
                photoPaths = emptyList()
                isErrorBanner = false
                statusBanner = msg
              }
              .onFailure { err ->
                isErrorBanner = true
                statusBanner = err.message ?: "Online upload failed (saved offline)."
              }
          }
        },
        modifier = Modifier.fillMaxWidth(),
      )

      // Mode 2: Offline SMS to 9704915150 + Mode 3: No Network Offline Save
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        Ux4gOutlinedButton(
          label = "SMS -> 9704915150",
          onClick = {
            val report = buildDraftReport() ?: return@Ux4gOutlinedButton
            onSaved(report)
            val hasSms = ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED
            if (hasSms) {
              SmsGatewayCodec.sendSmsReport(context, report)
                .onSuccess { msg ->
                  title = ""
                  description = ""
                  photoPaths = emptyList()
                  isErrorBanner = false
                  statusBanner = msg
                }
                .onFailure { err ->
                  isErrorBanner = true
                  statusBanner = err.message ?: "SMS failed"
                }
            } else {
              pendingSmsReport = report
              smsPermLauncher.launch(Manifest.permission.SEND_SMS)
            }
          },
          modifier = Modifier.weight(1f),
        )

        Ux4gButton(
          label = "Save Offline (USB)",
          containerColor = Ux4gColors.Success,
          onClick = {
            val report = buildDraftReport() ?: return@Ux4gButton
            onSaved(report)
            title = ""
            description = ""
            photoPaths = emptyList()
            isErrorBanner = false
            statusBanner = "Saved (${report.id}). Export ZIP in Exports tab."
          },
          modifier = Modifier.weight(1f),
        )
      }
      Spacer(modifier = Modifier.height(8.dp))
    }
  }
}
