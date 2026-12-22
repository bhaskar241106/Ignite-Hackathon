package `in`.gov.ap.trinetra.field.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object Ux4gColors {
  val Navy = Color(0xFF0F172A)
  val Primary = Color(0xFF1D4ED8)
  val PrimaryTint = Color(0xFFEFF6FF)
  val PrimaryBorder = Color(0xFFBFDBFE)

  val Background = Color(0xFFF1F5F9)
  val Surface = Color(0xFFFFFFFF)
  val SurfaceMuted = Color(0xFFF8FAFC)
  val Border = Color(0xFFE2E8F0)

  val TextPrimary = Color(0xFF0F172A)
  val TextSecondary = Color(0xFF475569)
  val TextMuted = Color(0xFF64748B)

  val Success = Color(0xFF047857)
  val SuccessBg = Color(0xFFECFDF5)
  val Warning = Color(0xFFB45309)
  val WarningBg = Color(0xFFFFFBEB)
  val Danger = Color(0xFFB91C1C)
  val DangerBg = Color(0xFFFEF2F2)
}

@Composable
fun Ux4gTheme(content: @Composable () -> Unit) {
  MaterialTheme(
    colorScheme = lightColorScheme(
      primary = Ux4gColors.Primary,
      onPrimary = Color.White,
      secondary = Ux4gColors.Navy,
      background = Ux4gColors.Background,
      surface = Ux4gColors.Surface,
      onBackground = Ux4gColors.TextPrimary,
      onSurface = Ux4gColors.TextPrimary,
      outline = Ux4gColors.Border,
    ),
    content = content,
  )
}

@Composable
fun Ux4gHeader(
  title: String,
  subtitle: String,
  statusText: String,
  statusOnline: Boolean,
) {
  Column(modifier = Modifier.fillMaxWidth().background(Ux4gColors.Navy).statusBarsPadding()) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 16.dp, vertical = 14.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Row(
        modifier = Modifier.weight(1f),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
      ) {
        Icon(
          imageVector = TrinetraIcons.Shield,
          contentDescription = "TRINETRA",
          tint = Color(0xFF60A5FA),
          modifier = Modifier.size(24.dp),
        )
        Column {
          Text(
            text = title,
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            letterSpacing = 0.5.sp,
          )
          Text(
            text = subtitle,
            fontSize = 11.sp,
            color = Color(0xFF94A3B8),
          )
        }
      }

      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier
          .clip(RoundedCornerShape(6.dp))
          .background(Color(0xFF1E293B))
          .padding(horizontal = 10.dp, vertical = 5.dp),
      ) {
        Box(
          modifier = Modifier
            .size(7.dp)
            .clip(CircleShape)
            .background(if (statusOnline) Color(0xFF34D399) else Color(0xFFFBBF24)),
        )
        Text(
          text = statusText,
          fontSize = 11.sp,
          fontWeight = FontWeight.Medium,
          color = Color.White,
        )
      }
    }
  }
}

@Composable
fun FieldSection(
  modifier: Modifier = Modifier,
  content: @Composable ColumnScope.() -> Unit,
) {
  Column(
    modifier = modifier
      .fillMaxWidth()
      .background(Ux4gColors.Surface)
      .padding(horizontal = 16.dp, vertical = 14.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
    content = content,
  )
}

@Composable
fun SectionDivider() {
  HorizontalDivider(thickness = 8.dp, color = Ux4gColors.Background)
}

@Composable
fun Ux4gBadge(
  text: String,
  textColor: Color = Ux4gColors.Primary,
  bgColor: Color = Ux4gColors.PrimaryTint,
) {
  Box(
    modifier = Modifier
      .clip(RoundedCornerShape(6.dp))
      .background(bgColor)
      .padding(horizontal = 8.dp, vertical = 3.dp),
  ) {
    Text(
      text = text,
      fontSize = 11.sp,
      fontWeight = FontWeight.SemiBold,
      color = textColor,
    )
  }
}

@Composable
fun Ux4gButton(
  label: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  icon: ImageVector? = null,
  enabled: Boolean = true,
  containerColor: Color = Ux4gColors.Primary,
) {
  Button(
    onClick = onClick,
    enabled = enabled,
    shape = RoundedCornerShape(10.dp),
    colors = ButtonDefaults.buttonColors(
      containerColor = containerColor,
      contentColor = Color.White,
    ),
    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    modifier = modifier.height(48.dp),
  ) {
    if (icon != null) {
      Icon(imageVector = icon, contentDescription = null, modifier = Modifier.size(18.dp))
      Spacer(modifier = Modifier.width(8.dp))
    }
    Text(text = label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
  }
}

@Composable
fun Ux4gOutlinedButton(
  label: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  icon: ImageVector? = null,
  enabled: Boolean = true,
) {
  OutlinedButton(
    onClick = onClick,
    enabled = enabled,
    shape = RoundedCornerShape(10.dp),
    border = BorderStroke(1.dp, Ux4gColors.Border),
    colors = ButtonDefaults.outlinedButtonColors(
      containerColor = Ux4gColors.Surface,
      contentColor = Ux4gColors.TextPrimary,
    ),
    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
    modifier = modifier.height(44.dp),
  ) {
    if (icon != null) {
      Icon(imageVector = icon, contentDescription = null, tint = Ux4gColors.Primary, modifier = Modifier.size(17.dp))
      Spacer(modifier = Modifier.width(6.dp))
    }
    Text(text = label, fontSize = 13.sp, fontWeight = FontWeight.Medium)
  }
}
