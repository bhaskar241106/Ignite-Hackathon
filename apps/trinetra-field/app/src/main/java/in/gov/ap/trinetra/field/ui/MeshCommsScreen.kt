package `in`.gov.ap.trinetra.field.ui

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import `in`.gov.ap.trinetra.field.audio.AudioRecorderManager
import `in`.gov.ap.trinetra.field.mesh.MeshNetworkManager
import `in`.gov.ap.trinetra.field.model.MeshMessage
import `in`.gov.ap.trinetra.field.model.MeshMessageType
import `in`.gov.ap.trinetra.field.ui.theme.FieldSection
import `in`.gov.ap.trinetra.field.ui.theme.TrinetraIcons
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gBadge
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gButton
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gColors
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gOutlinedButton
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun MeshCommsScreen(
  meshManager: MeshNetworkManager,
  audioManager: AudioRecorderManager,
) {
  val context = LocalContext.current
  val localIp by meshManager.localIp.collectAsStateWithLifecycle()
  val peers by meshManager.peers.collectAsStateWithLifecycle()
  val messages by meshManager.messages.collectAsStateWithLifecycle()

  var selectedTargetIp by remember { mutableStateOf<String?>(null) }
  var manualIpInput by remember { mutableStateOf("") }
  var chatInput by remember { mutableStateOf("") }
  var pendingPhotoFile by remember { mutableStateOf<File?>(null) }
  var statusNote by remember { mutableStateOf<String?>(null) }
  val timeFmt = remember { SimpleDateFormat("HH:mm:ss", Locale.US) }

  val recordingState by audioManager.recordingState.collectAsStateWithLifecycle()
  val isRecordingPtt = recordingState is AudioRecorderManager.RecordingState.Recording

  val audioPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (granted) {
      audioManager.startRecording(meshManager.meshMediaDir)
        .onSuccess { file ->
          statusNote = "Walkie-Talkie recording... Tap 'Stop & Send' when done."
        }
        .onFailure { statusNote = it.message }
    } else {
      statusNote = "Microphone permission required for Walkie-Talkie."
    }
  }

  val cameraLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.TakePicture(),
  ) { ok ->
    val file = pendingPhotoFile
    if (ok && file != null && file.exists() && file.length() > 0L) {
      meshManager.sendMediaFile(file, MeshMessageType.IMAGE, caption = "Field Photo", targetPeerIp = selectedTargetIp)
    }
    pendingPhotoFile = null
  }

  val cameraPermLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (granted) {
      // Need access to repository to create temp photo file
      // For now, use a simple file
      val f = java.io.File(context.cacheDir, "IMG_${System.currentTimeMillis()}.jpg")
      pendingPhotoFile = f
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", f)
      cameraLauncher.launch(uri)
    } else {
      statusNote = "Camera permission denied."
    }
  }

  val galleryLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.GetContent(),
  ) { uri ->
    if (uri != null) {
      // TODO: Use repository to copy URI to photo file
      // For now, just send if file exists
      val file = java.io.File(uri.path)
      if (file.exists()) {
        meshManager.sendMediaFile(file, MeshMessageType.IMAGE, caption = "Shared Image", targetPeerIp = selectedTargetIp)
      }
    }
  }

  // Walkie-talkie recording control
  val handlePttClick = {
    if (!isRecordingPtt) {
      val hasMic = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
      if (hasMic) {
        audioManager.startRecording(meshManager.meshMediaDir)
          .onSuccess { file ->
            statusNote = "Walkie-Talkie recording... Tap 'Stop & Send' when done."
          }
          .onFailure { statusNote = it.message }
      } else {
        audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
      }
    } else {
      val audioFile = audioManager.stopRecording()
      statusNote = null
      if (audioFile != null) {
        meshManager.sendMediaFile(
          file = audioFile,
          type = MeshMessageType.VOICE,
          caption = "Walkie-Talkie Voice Clip",
          targetPeerIp = selectedTargetIp,
        )
      }
    }
  }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(Ux4gColors.Background),
  ) {
    FieldSection {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Column {
          Text("Local Wi-Fi Router Mesh", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Ux4gColors.TextPrimary)
          Text(
            text = localIp?.let { "My IP: $it" } ?: "Connect to a Wi-Fi router (no internet needed)",
            fontSize = 12.sp,
            fontFamily = FontFamily.Monospace,
            color = if (localIp != null) Ux4gColors.Success else Ux4gColors.Danger,
          )
        }
        Ux4gBadge(
          text = "${peers.size} Peers",
          textColor = Ux4gColors.Primary,
          bgColor = Ux4gColors.PrimaryTint,
        )
      }

      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
          value = manualIpInput,
          onValueChange = { manualIpInput = it },
          placeholder = { Text("Peer IP (e.g. 192.168.1.45)", fontSize = 12.sp) },
          singleLine = true,
          modifier = Modifier.weight(1f),
        )
        Ux4gButton(
          label = "Connect",
          onClick = {
            if (manualIpInput.isNotBlank()) {
              meshManager.addManualPeer(manualIpInput)
              selectedTargetIp = manualIpInput.trim()
              manualIpInput = ""
            }
          },
        )
      }

      Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        FilterChip(
          selected = selectedTargetIp == null,
          onClick = { selectedTargetIp = null },
          shape = RoundedCornerShape(8.dp),
          label = { Text("All (${peers.size})", fontSize = 11.sp) },
          colors = FilterChipDefaults.filterChipColors(
            selectedContainerColor = Ux4gColors.PrimaryTint,
            selectedLabelColor = Ux4gColors.Primary,
          ),
        )
        peers.forEach { peer ->
          FilterChip(
            selected = selectedTargetIp == peer.ipAddress,
            onClick = { selectedTargetIp = peer.ipAddress },
            shape = RoundedCornerShape(8.dp),
            label = { Text("${peer.officerName} (${peer.ipAddress})", fontSize = 11.sp) },
            colors = FilterChipDefaults.filterChipColors(
              selectedContainerColor = Ux4gColors.PrimaryTint,
              selectedLabelColor = Ux4gColors.Primary,
            ),
          )
        }
      }
    }

    HorizontalDivider(color = Ux4gColors.Border)

    if (statusNote != null) {
      Box(
        modifier = Modifier
          .fillMaxWidth()
          .background(Ux4gColors.PrimaryTint)
          .padding(horizontal = 16.dp, vertical = 8.dp),
      ) {
        Text(statusNote!!, fontSize = 12.sp, color = Ux4gColors.Primary, fontWeight = FontWeight.Medium)
      }
    }

    LazyColumn(
      modifier = Modifier
        .weight(1f)
        .fillMaxWidth()
        .background(Ux4gColors.Background)
        .padding(horizontal = 12.dp, vertical = 10.dp),
      verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      if (messages.isEmpty()) {
        item {
          Text(
            "No messages yet. Connect phones to the same Wi-Fi router to exchange text, photos, or Walkie-Talkie voice clips.",
            fontSize = 12.sp,
            color = Ux4gColors.TextMuted,
            modifier = Modifier.padding(8.dp),
          )
        }
      } else {
        items(messages, key = { it.id }) { msg ->
          MeshMessageBubble(msg = msg, timeFmt = timeFmt, audioManager = audioManager)
        }
      }
    }

    Column(
      modifier = Modifier
        .fillMaxWidth()
        .background(Ux4gColors.Surface)
        .padding(horizontal = 12.dp, vertical = 10.dp),
      verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        Ux4gButton(
          label = if (isRecordingPtt) "Stop & Send" else "Walkie-Talkie",
          icon = TrinetraIcons.Mic,
          containerColor = if (isRecordingPtt) Ux4gColors.Danger else Ux4gColors.Success,
          onClick = handlePttClick,
          modifier = Modifier.weight(1f),
        )

        Ux4gOutlinedButton(
          label = "Camera",
          icon = TrinetraIcons.Camera,
          onClick = {
            val hasCam = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
            if (hasCam) {
              val f = java.io.File(context.cacheDir, "IMG_${System.currentTimeMillis()}.jpg")
              pendingPhotoFile = f
              val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", f)
              cameraLauncher.launch(uri)
            } else {
              cameraPermLauncher.launch(Manifest.permission.CAMERA)
            }
          },
        )

        Ux4gOutlinedButton(
          label = "Photo",
          icon = TrinetraIcons.PhotoLibrary,
          onClick = { galleryLauncher.launch("image/*") },
        )
      }

      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
          value = chatInput,
          onValueChange = { chatInput = it },
          placeholder = { Text("Message over Wi-Fi IP...", fontSize = 13.sp) },
          singleLine = true,
          modifier = Modifier.weight(1f),
        )
        Ux4gButton(
          label = "Send",
          icon = TrinetraIcons.Send,
          onClick = {
            if (chatInput.isNotBlank()) {
              meshManager.sendText(chatInput, targetPeerIp = selectedTargetIp)
              chatInput = ""
            }
          },
        )
      }
    }
  }
}

@Composable
private fun MeshMessageBubble(
  msg: MeshMessage,
  timeFmt: SimpleDateFormat,
  audioManager: AudioRecorderManager,
) {
  val bg = if (msg.outgoing) Ux4gColors.PrimaryTint else Ux4gColors.Surface
  val border = if (msg.outgoing) Ux4gColors.PrimaryBorder else Ux4gColors.Border
  Column(
    modifier = Modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(10.dp))
      .background(bg)
      .border(1.dp, border, RoundedCornerShape(10.dp))
      .padding(12.dp),
    verticalArrangement = Arrangement.spacedBy(4.dp),
  ) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
      Text(
        "${msg.senderName} (${msg.senderIp})",
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        color = Ux4gColors.Primary,
      )
      Text(
        "${timeFmt.format(Date(msg.timestampEpochMs))}${if (msg.hops > 0) " • ${msg.hops} hop" else ""}",
        fontSize = 10.sp,
        color = Ux4gColors.TextMuted,
      )
    }

    if (msg.text.isNotBlank()) {
      Text(msg.text, fontSize = 13.sp, color = Ux4gColors.TextPrimary)
    }

    if (msg.type == MeshMessageType.IMAGE && msg.mediaFilePath != null) {
      val bmp = remember(msg.mediaFilePath) { BitmapFactory.decodeFile(msg.mediaFilePath)?.asImageBitmap() }
      if (bmp != null) {
        Image(
          bitmap = bmp,
          contentDescription = "Mesh photo",
          contentScale = ContentScale.Crop,
          modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 180.dp)
            .clip(RoundedCornerShape(8.dp)),
        )
      }
    }

    if (msg.type == MeshMessageType.VOICE && msg.mediaFilePath != null) {
      Ux4gOutlinedButton(
        label = "Play Voice Clip",
        icon = TrinetraIcons.Mic,
        onClick = { audioManager.playAudio(msg.mediaFilePath) },
      )
    }
  }
}