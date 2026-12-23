package `in`.gov.ap.trinetra.field

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import `in`.gov.ap.trinetra.field.audio.WalkieTalkieRecorder
import `in`.gov.ap.trinetra.field.cloud.SupabaseUploader
import `in`.gov.ap.trinetra.field.data.IncidentStore
import `in`.gov.ap.trinetra.field.mesh.MeshEngine
import `in`.gov.ap.trinetra.field.ui.ExportsScreen
import `in`.gov.ap.trinetra.field.ui.FieldCaptureScreen
import `in`.gov.ap.trinetra.field.ui.MeshCommsScreen
import `in`.gov.ap.trinetra.field.ui.theme.TrinetraIcons
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gColors
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gHeader
import `in`.gov.ap.trinetra.field.ui.theme.Ux4gTheme
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class MainActivity : ComponentActivity() {
  private lateinit var store: IncidentStore
  private lateinit var uploader: SupabaseUploader
  private lateinit var meshEngine: MeshEngine
  private lateinit var recorder: WalkieTalkieRecorder
  private val json = Json { prettyPrint = true }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(android.graphics.Color.parseColor("#0F172A")),
      navigationBarStyle = SystemBarStyle.light(
        android.graphics.Color.WHITE,
        android.graphics.Color.WHITE,
      ),
    )
    store = IncidentStore(this)
    uploader = SupabaseUploader(this)
    meshEngine = MeshEngine(this, store.meshMediaDir)
    recorder = WalkieTalkieRecorder(this)
    meshEngine.start()

    setContent {
      Ux4gTheme {
        var selectedTab by remember { mutableIntStateOf(0) }
        var officerName by remember { mutableStateOf("Officer-AP") }
        var incidents by remember { mutableStateOf(store.loadIncidents()) }
        val localIp by meshEngine.localIp.collectAsState()
        val meshRunning by meshEngine.running.collectAsState()

        Scaffold(
          containerColor = Ux4gColors.Background,
          topBar = {
            Ux4gHeader(
              title = if (BuildConfig.IS_GATEWAY_BUILD) "TRINETRA GATEWAY" else "TRINETRA POLICE",
              subtitle = if (BuildConfig.IS_GATEWAY_BUILD) "SMS Scraper (9704915150) & Field" else "AP Police Field Intelligence",
              statusText = if (meshRunning && localIp != null) "Mesh Ready" else "Offline Mode",
              statusOnline = meshRunning && localIp != null,
            )
          },
          bottomBar = {
            Column(modifier = Modifier.fillMaxWidth()) {
              HorizontalDivider(color = Ux4gColors.Border)
              NavigationBar(
                containerColor = Color.White,
                tonalElevation = 0.dp,
                modifier = Modifier.navigationBarsPadding(),
              ) {
                val itemColors = NavigationBarItemDefaults.colors(
                  selectedIconColor = Ux4gColors.Primary,
                  selectedTextColor = Ux4gColors.Primary,
                  indicatorColor = Ux4gColors.PrimaryTint,
                  unselectedIconColor = Ux4gColors.TextMuted,
                  unselectedTextColor = Ux4gColors.TextMuted,
                )
                NavigationBarItem(
                  selected = selectedTab == 0,
                  onClick = { selectedTab = 0 },
                  colors = itemColors,
                  icon = {
                    Icon(
                      imageVector = TrinetraIcons.MyLocation,
                      contentDescription = "GPS Capture",
                      modifier = Modifier.size(22.dp),
                    )
                  },
                  label = { Text("Report", fontSize = 12.sp, fontWeight = FontWeight.SemiBold) },
                )
                NavigationBarItem(
                  selected = selectedTab == 1,
                  onClick = { selectedTab = 1 },
                  colors = itemColors,
                  icon = {
                    Icon(
                      imageVector = TrinetraIcons.Usb,
                      contentDescription = "USB Exports",
                      modifier = Modifier.size(22.dp),
                    )
                  },
                  label = {
                    Text(
                      if (incidents.isEmpty()) "Exports" else "Exports (${incidents.size})",
                      fontSize = 12.sp,
                      fontWeight = FontWeight.SemiBold,
                    )
                  },
                )
                NavigationBarItem(
                  selected = selectedTab == 2,
                  onClick = { selectedTab = 2 },
                  colors = itemColors,
                  icon = {
                    Icon(
                      imageVector = TrinetraIcons.WifiMesh,
                      contentDescription = "Mesh Comms",
                      modifier = Modifier.size(22.dp),
                    )
                  },
                  label = { Text("Mesh", fontSize = 12.sp, fontWeight = FontWeight.SemiBold) },
                )
              }
            }
          },
        ) { padding ->
          Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (selectedTab) {
              0 -> FieldCaptureScreen(
                store = store,
                uploader = uploader,
                officerName = officerName,
                onOfficerNameChange = {
                  officerName = it
                  meshEngine.setOfficerName(it)
                },
                onSaved = { report ->
                  incidents = store.saveIncident(report)
                },
              )
              1 -> ExportsScreen(
                incidents = incidents,
                uploader = uploader,
                onRefresh = { incidents = store.loadIncidents() },
                onMarkExported = { ids ->
                  incidents = store.markAllExported(ids)
                },
                onShareViaMesh = { inc ->
                  meshEngine.sendIncidentBundle(
                    incidentJson = json.encodeToString(inc),
                    summaryText = "[${inc.id}] ${inc.title} (${inc.severity}) @ ${inc.latitude}, ${inc.longitude} — ${inc.description}",
                  )
                  selectedTab = 2
                },
              )
              2 -> MeshCommsScreen(
                meshEngine = meshEngine,
                store = store,
                recorder = recorder,
              )
            }
          }
        }
      }
    }
  }

  override fun onDestroy() {
    super.onDestroy()
    recorder.stopPlayback()
    recorder.stopRecording()
    meshEngine.stop()
  }
}
