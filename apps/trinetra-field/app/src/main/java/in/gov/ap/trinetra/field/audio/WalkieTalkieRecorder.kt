package `in`.gov.ap.trinetra.field.audio

import android.content.Context
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import java.io.File

class WalkieTalkieRecorder(private val context: Context) {
  private var recorder: MediaRecorder? = null
  private var currentFile: File? = null
  private var player: MediaPlayer? = null

  fun startRecording(outputDir: File): Result<File> {
    return runCatching {
      stopRecording()
      outputDir.mkdirs()
      val outFile = File(outputDir, "PTT_${System.currentTimeMillis()}.m4a")
      val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        MediaRecorder(context)
      } else {
        @Suppress("DEPRECATION")
        MediaRecorder()
      }
      mr.setAudioSource(MediaRecorder.AudioSource.MIC)
      mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      mr.setAudioEncodingBitRate(64_000)
      mr.setAudioSamplingRate(16_000)
      mr.setOutputFile(outFile.absolutePath)
      mr.prepare()
      mr.start()
      recorder = mr
      currentFile = outFile
      outFile
    }
  }

  fun stopRecording(): File? {
    val file = currentFile
    runCatching {
      recorder?.apply {
        stop()
        release()
      }
    }
    recorder = null
    currentFile = null
    return if (file != null && file.exists() && file.length() > 0L) file else null
  }

  fun playAudio(filePath: String, onComplete: () -> Unit = {}) {
    stopPlayback()
    runCatching {
      val mp = MediaPlayer().apply {
        setDataSource(filePath)
        prepare()
        setOnCompletionListener {
          onComplete()
        }
        start()
      }
      player = mp
    }
  }

  fun stopPlayback() {
    runCatching {
      player?.apply {
        if (isPlaying) stop()
        release()
      }
    }
    player = null
  }
}
