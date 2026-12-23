package `in`.gov.ap.trinetra.field.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import `in`.gov.ap.trinetra.field.cloud.SupabaseUploader
import `in`.gov.ap.trinetra.field.data.UsbExporter
import `in`.gov.ap.trinetra.field.model.IncidentReport
import `in`.gov.ap.trinetra.field.sms.SmsGatewayCodec
import `in`.gov.ap.trinetra.field.ui.theme.FieldSection
import `in`.gov.ap.trinetra.field.ui.theme.SectionDivider
import `in`.gov.ap.trinetra.field.ui.theme.TrinetraIcons
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gBadge
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gButton
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gColors
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gOutlinedButton
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ExportsScreen(
  incidents: List<IncidentReport>,
  uploader: SupabaseUploader,
  onRefresh: () -> Unit,
  onMarkExported: (Set<String>) -> Unit,
  onShareViaMesh: (IncidentReport) -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var exportMessage by remember { mutableStateOf<String?>(null) }
  var exportError by remember { mutableStateOf<String?>(null) }
  var cloudEmail by remember { mutableStateOf(uploader.signedInEmail ?: "") }
  var cloudPassword by remember { mutableStateOf("") }
  var signedInEmail by remember { mutableStateOf(uploader.signedInEmail) }
  var smsGatewayOn by remember { mutableStateOf(uploader.smsGatewayEnabled) }
  val fmt = remember { SimpleDateFormat("dd MMM HH:mm", Locale.US) }

  val receiveSmsPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestMultiplePermissions(),
  ) { perms ->
    val ok = perms[Manifest.permission.RECEIVE_SMS] == true
    smsGatewayOn = ok
    uploader.smsGatewayEnabled = ok
    if (!ok) exportError = "RECEIVE_SMS permission denied — cannot run SMS Gateway Receiver."
  }

  val sendSmsPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (!granted) exportError = "SEND_SMS permission denied."
  }

  LazyColumn(
    modifier = Modifier
      .fillMaxSize()
      .background(Ux4gColors.Background),
  ) {
    // Cloud Sign-In & Mode 2 SMS Gateway Receiver (9704915150)
    item {
      FieldSection {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text("Cloud Sync & SMS Gateway", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Ux4gColors.TextPrimary)
            Text(
              if (signedInEmail != null) "Signed in: $signedInEmail" else "Sign in once for Mode 1 Online & Mode 2 SMS Gateway",
              fontSize = 12.sp,
              color = if (signedInEmail != null) Ux4gColors.Success else Ux4gColors.TextSecondary,
            )
          }
          if (signedInEmail != null) {
            TextButton(onClick = {
              uploader.signOut()
              signedInEmail = null
            }) {
              Text("Sign Out", fontSize = 12.sp)
            }
          }
        }

        if (signedInEmail == null) {
          OutlinedTextField(
            value = cloudEmail,
            onValueChange = { cloudEmail = it },
            label = { Text("Officer Email") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
          )
          OutlinedTextField(
            value = cloudPassword,
            onValueChange = { cloudPassword = it },
            label = { Text("Password") },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth(),
          )
          Ux4gButton(
            label = "Connect to TRINETRA Cloud",
            onClick = {
              exportError = null
              exportMessage = null
              scope.launch {
                uploader.signIn(cloudEmail, cloudPassword)
                  .onSuccess { email ->
                    signedInEmail = email
                    cloudPassword = ""
                    exportMessage = "Connected to TRINETRA Cloud as $email"
                  }
                  .onFailure { err ->
                    exportError = err.message ?: "Cloud sign-in failed"
                  }
              }
            },
            modifier = Modifier.fillMaxWidth(),
          )
        }

        if (`in`.gov.ap.trinetra.field.BuildConfig.IS_GATEWAY_BUILD) {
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
            Column(modifier = Modifier.weight(1f)) {
              Text("SMS Gateway Receiver (9704915150)", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ux4gColors.TextPrimary)
              Text("Scrapes incoming TRN1|... SMS and forwards to website", fontSize = 11.sp, color = Ux4gColors.TextMuted)
            }
            Switch(
              checked = smsGatewayOn,
              onCheckedChange = { enable ->
                if (enable) {
                  val hasRx = ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
                  if (hasRx) {
                    smsGatewayOn = true
                    uploader.smsGatewayEnabled = true
                  } else {
                    receiveSmsPermLauncher.launch(arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS))
                  }
                } else {
                  smsGatewayOn = false
                  uploader.smsGatewayEnabled = false
                }
              },
            )
          }
        }
      }
      SectionDivider()
    }

    // Mode 3: USB Snowball Export Section
    item {
      FieldSection {
        Text(
          text = "Mode 3: No-Network USB Bundle Export",
          fontSize = 16.sp,
          fontWeight = FontWeight.Bold,
          color = Ux4gColors.TextPrimary,
        )
        Text(
          text = "Packages GPS coordinates, notes, CSV/JSON & photos into Download/TrinetraExports/ (.zip) to upload on the website.",
          fontSize = 12.sp,
          color = Ux4gColors.TextSecondary,
          lineHeight = 17.sp,
        )

        Ux4gButton(
          label = "Export All (${incidents.size}) to USB (.zip)",
          icon = TrinetraIcons.Usb,
          enabled = incidents.isNotEmpty(),
          onClick = {
            exportMessage = null
            exportError = null
            UsbExporter.exportBundle(context, incidents)
              .onSuccess { res ->
                exportMessage = "Exported ${res.incidentCount} incidents (${res.photoCount} photos) to ${res.displayPath}"
                onMarkExported(incidents.map { it.id }.toSet())
              }
              .onFailure { err ->
                exportError = err.message ?: "Export failed"
              }
          },
          modifier = Modifier.fillMaxWidth(),
        )

        if (exportMessage != null) {
          Box(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(8.dp))
              .background(Ux4gColors.SuccessBg)
              .padding(12.dp),
          ) {
            Text(exportMessage!!, color = Ux4gColors.Success, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
          }
        }
        if (exportError != null) {
          Box(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(8.dp))
              .background(Ux4gColors.DangerBg)
              .padding(12.dp),
          ) {
            Text(exportError!!, color = Ux4gColors.Danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
          }
        }
      }
      SectionDivider()
    }

    // Saved Reports Header
    item {
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .background(Ux4gColors.Surface)
          .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text("Saved Incident Reports (${incidents.size})", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Ux4gColors.TextPrimary)
        TextButton(onClick = onRefresh) {
          Text("Refresh", fontSize = 12.sp)
        }
      }
      HorizontalDivider(color = Ux4gColors.Border)
    }

    if (incidents.isEmpty()) {
      item {
        Box(
          modifier = Modifier
            .fillMaxWidth()
            .background(Ux4gColors.Surface)
            .padding(vertical = 40.dp, horizontal = 16.dp),
          contentAlignment = Alignment.Center,
        ) {
          Text(
            "No offline incidents saved yet. Capture one in the Report tab.",
            color = Ux4gColors.TextMuted,
            fontSize = 13.sp,
          )
        }
      }
    } else {
      items(incidents, key = { it.id }) { inc ->
        SavedIncidentRow(
          inc = inc,
          formattedDate = fmt.format(Date(inc.createdAtEpochMs)),
          onUploadOnline = {
            exportMessage = null
            exportError = null
            scope.launch {
              uploader.uploadIncidentReport(inc)
                .onSuccess { msg -> exportMessage = msg }
                .onFailure { err -> exportError = err.message ?: "Upload failed" }
            }
          },
          onSendSms = {
            val hasSms = ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED
            if (hasSms) {
              SmsGatewayCodec.sendSmsReport(context, inc)
                .onSuccess { msg -> exportMessage = msg }
                .onFailure { err -> exportError = err.message ?: "SMS failed" }
            } else {
              sendSmsPermLauncher.launch(Manifest.permission.SEND_SMS)
            }
          },
          onShareViaMesh = { onShareViaMesh(inc) },
        )
        HorizontalDivider(color = Ux4gColors.Border)
      }
    }
  }
}

@Composable
private fun SavedIncidentRow(
  inc: IncidentReport,
  formattedDate: String,
  onUploadOnline: () -> Unit,
  onSendSms: () -> Unit,
  onShareViaMesh: () -> Unit,
) {
  val severityColor = when (inc.severity.lowercase(Locale.US)) {
    "critical", "high" -> Ux4gColors.Danger
    "medium" -> Ux4gColors.Warning
    else -> Ux4gColors.Success
  }

  Column(
    modifier = Modifier
      .fillMaxWidth()
      .background(Ux4gColors.Surface)
      .padding(horizontal = 16.dp, vertical = 14.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.Top,
    ) {
      Column(modifier = Modifier.weight(1f)) {
        Text(inc.id, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Ux4gColors.TextPrimary)
        Text(inc.title, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Ux4gColors.TextSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
      }
      Ux4gBadge(
        text = if (inc.exportedToUsb) "USB Exported" else "Local Only",
        textColor = if (inc.exportedToUsb) Ux4gColors.Success else Ux4gColors.Warning,
        bgColor = if (inc.exportedToUsb) Ux4gColors.SuccessBg else Ux4gColors.WarningBg,
      )
    }

    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
      MetaLabel("Category", inc.category, Ux4gColors.TextPrimary, Modifier.weight(1f))
      MetaLabel("Severity", inc.severity, severityColor, Modifier.weight(0.8f))
      MetaLabel("Time", formattedDate, Ux4gColors.TextPrimary, Modifier.weight(1f))
    }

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
      Column {
        Text("GPS Coordinates", fontSize = 11.sp, color = Ux4gColors.TextMuted)
        Text(
          text = "${String.format(Locale.US, "%.5f", inc.latitude)}, ${String.format(Locale.US, "%.5f", inc.longitude)}",
          fontSize = 13.sp,
          fontFamily = FontFamily.Monospace,
          fontWeight = FontWeight.SemiBold,
          color = Ux4gColors.Primary,
        )
      }
      Column(horizontalAlignment = Alignment.End) {
        Text("Photos", fontSize = 11.sp, color = Ux4gColors.TextMuted)
        Text("${inc.photoPaths.size}", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Ux4gColors.TextPrimary)
      }
    }

    if (inc.description.isNotBlank()) {
      Text(inc.description, fontSize = 13.sp, color = Ux4gColors.TextSecondary, lineHeight = 18.sp)
    }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
      Ux4gOutlinedButton(label = "Upload Online", onClick = onUploadOnline, modifier = Modifier.weight(1f))
      Ux4gOutlinedButton(label = "SMS 9704915150", onClick = onSendSms, modifier = Modifier.weight(1f))
    }
    Ux4gOutlinedButton(
      label = "Send to Police Mesh",
      icon = TrinetraIcons.WifiMesh,
      onClick = onShareViaMesh,
      modifier = Modifier.fillMaxWidth(),
    )
  }
}

@Composable
private fun MetaLabel(label: String, value: String, valueColor: Color, modifier: Modifier = Modifier) {
  Column(modifier = modifier) {
    Text(label, fontSize = 11.sp, color = Ux4gColors.TextMuted)
    Text(value, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = valueColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
  }
}
