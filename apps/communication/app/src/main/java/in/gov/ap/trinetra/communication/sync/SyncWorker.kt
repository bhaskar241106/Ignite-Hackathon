package `in`.gov.ap.trinetra.communication.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import `in`.gov.ap.trinetra.communication.data.CommunicationDatabase
import `in`.gov.ap.trinetra.communication.transport.InternetSyncTransport

/**
 * WorkManager background worker that synchronises pending Room messages
 * to Supabase when network connectivity returns, preserving original timestamps.
 */
class SyncWorker(
  appContext: Context,
  params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

  override suspend fun doWork(): Result {
    val url = inputData.getString("supabase_url").orEmpty()
    val anonKey = inputData.getString("supabase_anon_key").orEmpty()
    val jwt = inputData.getString("user_jwt").orEmpty()
    if (url.isBlank() || anonKey.isBlank() || jwt.isBlank()) {
      return Result.retry()
    }

    val dao = CommunicationDatabase.get(applicationContext).dao()
    val transport = InternetSyncTransport(url, anonKey, jwt)
    val pending = dao.getPendingSyncMessages()
    var anyFailure = false

    for (msg in pending) {
      val res = transport.syncMessage(msg)
      if (res.isSuccess) {
        dao.markSynced(msg.messageId)
      } else {
        anyFailure = true
        dao.updateDeliveryAttempt(
          msg.messageId,
          msg.deliveryStatus,
          System.currentTimeMillis(),
          res.exceptionOrNull()?.message,
        )
      }
    }

    return if (anyFailure) Result.retry() else Result.success()
  }
}
