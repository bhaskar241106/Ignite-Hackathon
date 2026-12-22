package `in`.gov.ap.trinetra.field.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

object TrinetraIcons {
  val Shield: ImageVector by lazy {
    materialIcon("Shield") {
      path(fill = SolidColor(Color.Black), pathFillType = PathFillType.NonZero) {
        moveTo(12f, 2f)
        lineTo(4f, 5f)
        verticalLineTo(11.09f)
        curveTo(4f, 16.14f, 7.41f, 20.85f, 12f, 22f)
        curveTo(16.59f, 20.85f, 20f, 16.14f, 20f, 11.09f)
        verticalLineTo(5f)
        lineTo(12f, 2f)
        close()
      }
    }
  }

  val MyLocation: ImageVector by lazy {
    materialIcon("MyLocation") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(12f, 8f)
        curveTo(9.79f, 8f, 8f, 9.79f, 8f, 12f)
        reflectiveCurveTo(9.79f, 16f, 12f, 16f)
        reflectiveCurveTo(16f, 14.21f, 16f, 12f)
        reflectiveCurveTo(14.21f, 8f, 12f, 8f)
        close()
        moveTo(20.94f, 11f)
        curveTo(20.48f, 6.83f, 17.17f, 3.52f, 13f, 3.06f)
        verticalLineTo(1f)
        horizontalLineTo(11f)
        verticalLineTo(3.06f)
        curveTo(6.83f, 3.52f, 3.52f, 6.83f, 3.06f, 11f)
        horizontalLineTo(1f)
        verticalLineTo(13f)
        horizontalLineTo(3.06f)
        curveTo(3.52f, 17.17f, 6.83f, 20.48f, 11f, 20.94f)
        verticalLineTo(23f)
        horizontalLineTo(13f)
        verticalLineTo(20.94f)
        curveTo(17.17f, 20.48f, 20.48f, 17.17f, 20.94f, 13f)
        horizontalLineTo(23f)
        verticalLineTo(11f)
        horizontalLineTo(20.94f)
        close()
        moveTo(12f, 19f)
        curveTo(8.13f, 19f, 5f, 15.87f, 5f, 12f)
        reflectiveCurveTo(8.13f, 5f, 12f, 5f)
        reflectiveCurveTo(19f, 8.13f, 19f, 12f)
        reflectiveCurveTo(15.87f, 19f, 12f, 19f)
        close()
      }
    }
  }

  val Camera: ImageVector by lazy {
    materialIcon("Camera") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(9f, 2f)
        lineTo(7.17f, 4f)
        horizontalLineTo(4f)
        curveTo(2.9f, 4f, 2f, 4.9f, 2f, 6f)
        verticalLineTo(18f)
        curveTo(2f, 19.1f, 2.9f, 20f, 4f, 20f)
        horizontalLineTo(20f)
        curveTo(21.1f, 20f, 22f, 19.1f, 22f, 18f)
        verticalLineTo(6f)
        curveTo(22f, 4.9f, 21.1f, 4f, 20f, 4f)
        horizontalLineTo(16.83f)
        lineTo(15f, 2f)
        horizontalLineTo(9f)
        close()
        moveTo(12f, 17f)
        curveTo(9.24f, 17f, 7f, 14.76f, 7f, 12f)
        reflectiveCurveTo(9.24f, 7f, 12f, 7f)
        reflectiveCurveTo(17f, 9.24f, 17f, 12f)
        reflectiveCurveTo(14.76f, 17f, 12f, 17f)
        close()
      }
    }
  }

  val PhotoLibrary: ImageVector by lazy {
    materialIcon("PhotoLibrary") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(21f, 19f)
        verticalLineTo(5f)
        curveTo(21f, 3.9f, 20.1f, 3f, 19f, 3f)
        horizontalLineTo(5f)
        curveTo(3.9f, 3f, 3f, 3.9f, 3f, 5f)
        verticalLineTo(19f)
        curveTo(3f, 20.1f, 3.9f, 21f, 5f, 21f)
        horizontalLineTo(19f)
        curveTo(20.1f, 21f, 21f, 20.1f, 21f, 19f)
        close()
        moveTo(8.5f, 13.5f)
        lineTo(11f, 16.51f)
        lineTo(14.5f, 12f)
        lineTo(19f, 18f)
        horizontalLineTo(5f)
        lineTo(8.5f, 13.5f)
        close()
      }
    }
  }

  val Usb: ImageVector by lazy {
    materialIcon("Usb") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(15f, 7f)
        verticalLineTo(11f)
        horizontalLineTo(16f)
        verticalLineTo(13f)
        horizontalLineTo(13f)
        verticalLineTo(5f)
        horizontalLineTo(15f)
        lineTo(12f, 1f)
        lineTo(9f, 5f)
        horizontalLineTo(11f)
        verticalLineTo(13f)
        horizontalLineTo(8f)
        verticalLineTo(10.93f)
        curveTo(8.7f, 10.56f, 9.2f, 9.85f, 9.2f, 9f)
        curveTo(9.2f, 7.79f, 8.21f, 6.8f, 7f, 6.8f)
        reflectiveCurveTo(4.8f, 7.79f, 4.8f, 9f)
        curveTo(4.8f, 9.85f, 5.3f, 10.56f, 6f, 10.93f)
        verticalLineTo(13f)
        curveTo(6f, 14.11f, 6.89f, 15f, 8f, 15f)
        horizontalLineTo(11f)
        verticalLineTo(18.05f)
        curveTo(10.29f, 18.41f, 9.8f, 19.15f, 9.8f, 20f)
        curveTo(9.8f, 21.21f, 10.79f, 22.2f, 12f, 22.2f)
        reflectiveCurveTo(14.2f, 21.21f, 14.2f, 20f)
        curveTo(14.2f, 19.15f, 13.71f, 18.41f, 13f, 18.05f)
        verticalLineTo(15f)
        horizontalLineTo(16f)
        curveTo(17.11f, 15f, 18f, 14.11f, 18f, 13f)
        verticalLineTo(11f)
        horizontalLineTo(19f)
        verticalLineTo(7f)
        horizontalLineTo(15f)
        close()
      }
    }
  }

  val WifiMesh: ImageVector by lazy {
    materialIcon("WifiMesh") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(12f, 3f)
        curveTo(7.03f, 3f, 2.58f, 5.21f, 0f, 8.71f)
        lineTo(1.61f, 10.31f)
        curveTo(3.8f, 7.21f, 7.64f, 5.2f, 12f, 5.2f)
        reflectiveCurveTo(20.2f, 7.21f, 22.39f, 10.31f)
        lineTo(24f, 8.71f)
        curveTo(21.42f, 5.21f, 16.97f, 3f, 12f, 3f)
        close()
        moveTo(12f, 8f)
        curveTo(8.56f, 8f, 5.51f, 9.65f, 3.63f, 12.22f)
        lineTo(5.26f, 13.84f)
        curveTo(6.73f, 11.67f, 9.2f, 10.2f, 12f, 10.2f)
        reflectiveCurveTo(17.27f, 11.67f, 18.74f, 13.84f)
        lineTo(20.37f, 12.22f)
        curveTo(18.49f, 9.65f, 15.44f, 8f, 12f, 8f)
        close()
        moveTo(12f, 13f)
        curveTo(10.07f, 13f, 8.43f, 14.07f, 7.56f, 15.65f)
        lineTo(12f, 20.1f)
        lineTo(16.44f, 15.65f)
        curveTo(15.57f, 14.07f, 13.93f, 13f, 12f, 13f)
        close()
      }
    }
  }

  val Mic: ImageVector by lazy {
    materialIcon("Mic") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(12f, 14f)
        curveTo(13.66f, 14f, 15f, 12.66f, 15f, 11f)
        verticalLineTo(5f)
        curveTo(15f, 3.34f, 13.66f, 2f, 12f, 2f)
        reflectiveCurveTo(9f, 3.34f, 9f, 5f)
        verticalLineTo(11f)
        curveTo(9f, 12.66f, 10.34f, 14f, 12f, 14f)
        close()
        moveTo(17.3f, 11f)
        curveTo(17.3f, 14f, 14.76f, 16.1f, 12f, 16.1f)
        reflectiveCurveTo(6.7f, 14f, 6.7f, 11f)
        horizontalLineTo(5f)
        curveTo(5f, 14.41f, 7.72f, 17.23f, 11f, 17.72f)
        verticalLineTo(21f)
        horizontalLineTo(13f)
        verticalLineTo(17.72f)
        curveTo(16.28f, 17.23f, 19f, 14.41f, 19f, 11f)
        horizontalLineTo(17.3f)
        close()
      }
    }
  }

  val Send: ImageVector by lazy {
    materialIcon("Send") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(2.01f, 21f)
        lineTo(23f, 12f)
        lineTo(2.01f, 3f)
        lineTo(2f, 10f)
        lineTo(17f, 12f)
        lineTo(2f, 14f)
        lineTo(2.01f, 21f)
        close()
      }
    }
  }

  private fun materialIcon(
    name: String,
    block: ImageVector.Builder.() -> Unit,
  ): ImageVector {
    return ImageVector.Builder(
      name = name,
      defaultWidth = 24.dp,
      defaultHeight = 24.dp,
      viewportWidth = 24f,
      viewportHeight = 24f,
    ).apply(block).build()
  }
}
