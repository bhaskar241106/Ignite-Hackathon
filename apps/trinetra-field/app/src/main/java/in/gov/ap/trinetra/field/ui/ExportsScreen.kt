package `in`.gov.ap.trinetra.field.ui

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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import `in`.gov.ap.trinetra.field.data.UsbExporter
import `in`.gov.ap.trinetra.field.model.IncidentReport
import `in`.gov.ap.trinetra.field.ui.theme.FieldSection
import `in`.gov.ap.trinetra.field.ui.theme.SectionDivider
import `in`.gov.ap.trinetra.field.ui.theme.TrinetraIcons
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gBadge
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gButton
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gColors
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gOutlinedButton
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ExportsScreen(
  incidents: List<IncidentReport>,
  onMarkExported: (Set<String>) -> Unit,
  onShareViaMesh: (IncidentReport) -> Unit,
) {
  val context = LocalContext.current
  var exportMessage by remember { mutableStateOf<String?>(null) }
  var exportError by remember { mutableStateOf<String?>(null) }
  val fmt = remember { SimpleDateFormat("dd MMM HH:mm", Locale.US) }

  LazyColumn(
    modifier = Modifier
      .fillMaxSize()
      .background(Ux4gColors.Background),
  ) {
    // USB Snowball Export Section
    item {
      FieldSection {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = "USB Bundle Export",
              fontSize = 17.sp,
              fontWeight = FontWeight.Bold,
              color = Ux4gColors.TextPrimary,
            )
            Text(
              text = "Packages GPS coordinates, notes, CSV/JSON & photos into Download/TrinetraExports/",
              fontSize = 12.sp,
              color = Ux4gColors.TextSecondary,
              lineHeight = 17.sp,
            )
          }
        }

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
          .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text = "Saved Incident Reports",
          fontSize = 15.sp,
          fontWeight = FontWeight.Bold,
          color = Ux4gColors.TextPrimary,
        )
        Text(
          text = "${incidents.size} total",
          fontSize = 12.sp,
          fontWeight = FontWeight.Medium,
          color = Ux4gColors.TextMuted,
        )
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
        Text(
          text = inc.id,
          fontSize = 15.sp,
          fontWeight = FontWeight.Bold,
          color = Ux4gColors.TextPrimary,
        )
        Text(
          text = inc.title,
          fontSize = 14.sp,
          fontWeight = FontWeight.Medium,
          color = Ux4gColors.TextSecondary,
          maxLines = 2,
          overflow = TextOverflow.Ellipsis,
        )
      }
      Ux4gBadge(
        text = if (inc.exportedToUsb) "USB Exported" else "Local Only",
        textColor = if (inc.exportedToUsb) Ux4gColors.Success else Ux4gColors.Warning,
        bgColor = if (inc.exportedToUsb) Ux4gColors.SuccessBg else Ux4gColors.WarningBg,
      )
    }

    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
    ) {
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
        Text(
          text = "${inc.photoPaths.size}",
          fontSize = 13.sp,
          fontWeight = FontWeight.Bold,
          color = Ux4gColors.TextPrimary,
        )
      }
    }

    if (inc.description.isNotBlank()) {
      Text(
        text = inc.description,
        fontSize = 13.sp,
        color = Ux4gColors.TextSecondary,
        lineHeight = 18.sp,
      )
    }

    Ux4gOutlinedButton(
      label = "Send to Police Mesh (Phase 2)",
      icon = TrinetraIcons.WifiMesh,
      onClick = onShareViaMesh,
      modifier = Modifier.fillMaxWidth(),
    )
  }
}

@Composable
private fun MetaLabel(
  label: String,
  value: String,
  valueColor: Color,
  modifier: Modifier = Modifier,
) {
  Column(modifier = modifier) {
    Text(label, fontSize = 11.sp, color = Ux4gColors.TextMuted)
    Text(
      text = value,
      fontSize = 13.sp,
      fontWeight = FontWeight.SemiBold,
      color = valueColor,
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
    )
  }
}
