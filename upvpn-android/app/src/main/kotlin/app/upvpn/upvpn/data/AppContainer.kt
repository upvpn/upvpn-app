package app.upvpn.upvpn.data

import android.content.Context
import app.upvpn.upvpn.BuildConfig
import app.upvpn.upvpn.data.db.VPNDatabase
import app.upvpn.upvpn.network.AuthInterceptor
import app.upvpn.upvpn.network.VPNApiService
import app.upvpn.upvpn.auth.GoogleSignInManager
import app.upvpn.upvpn.auth.GoogleSignInManagerImpl
import app.upvpn.upvpn.notification.VPNNotificationManager
import app.upvpn.upvpn.review.InAppReviewManager
import app.upvpn.upvpn.review.InAppReviewManagerImpl
import app.upvpn.upvpn.service.client.VPNServiceConnectionManager
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import com.skydoves.sandwich.retrofit.adapters.ApiResponseCallAdapterFactory
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import java.util.concurrent.TimeUnit


interface AppContainer {
    val appScope: CoroutineScope
    val vpnRepository: VPNRepository
    val vpnSessionRepository: VPNSessionRepository
    val settingsRepository: SettingsRepository
    val planRepository: PlanRepository
    val serviceConnectionManager: VPNServiceConnectionManager
    val vpnNotificationManager: VPNNotificationManager
    val inAppReviewManager: InAppReviewManager
    val googleSignInManager: GoogleSignInManager
    fun init()
}

class DefaultAppContainer(private val context: Context) : AppContainer {
    private val baseUrl = "${BuildConfig.UPVPN_BASE_URL}/api/"

    override val appScope by lazy { CoroutineScope(SupervisorJob()) }

    override fun init() {
        synchronized(this) {
            runBlocking {
                // init device
                vpnRepository.initDevice()
                // stale VPN sessions are marked for reclaim by the VPN service process when
                // it starts (VPNOrchestrator), not here: this also runs in the UI process,
                // which may start while the service holds the session in progress
                // create VPN session status notification channel
                vpnNotificationManager.createChannels()
            }
        }
    }

    private val vpnDatabase: VPNDatabase by lazy {
        VPNDatabase.getDatabase(context)
    }

    private val okHttpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .addInterceptor(AuthInterceptor {
            vpnDatabase.userDao().getUserSync()?.token
        })
        .build()

    private val json = Json {
        // the API may add keys (e.g. to a location) without breaking this app
        ignoreUnknownKeys = true
        // an unknown enum value (e.g. a new location tier) or an explicit null for a
        // property with a default falls back to that default instead of failing to decode
        coerceInputValues = true
    }

    private val retrofit: Retrofit = Retrofit.Builder()
        .client(okHttpClient)
        .addConverterFactory(
            json.asConverterFactory("application/json".toMediaType())
        )
        .addCallAdapterFactory(ApiResponseCallAdapterFactory.create(appScope))
        .baseUrl(baseUrl)
        .build()

    private val retrofitService: VPNApiService by lazy {
        retrofit.create(VPNApiService::class.java)
    }

    override val vpnRepository: VPNRepository by lazy {
        DefaultVPNRepository(retrofitService, vpnDatabase)
    }

    override val vpnSessionRepository: VPNSessionRepository by lazy {
        DefaultVPNSessionRepository(retrofitService, vpnDatabase)
    }

    override val settingsRepository: SettingsRepository by lazy {
        DefaultSettingsRepository(vpnDatabase)
    }

    override val planRepository: PlanRepository by lazy {
        DefaultPlanRepository(retrofitService, vpnDatabase)
    }

    override val serviceConnectionManager: VPNServiceConnectionManager by lazy {
        VPNServiceConnectionManager(context)
    }

    override val vpnNotificationManager: VPNNotificationManager by lazy {
        VPNNotificationManager(context)
    }

    override val inAppReviewManager: InAppReviewManager by lazy {
        InAppReviewManagerImpl(context)
    }

    override val googleSignInManager: GoogleSignInManager by lazy {
        GoogleSignInManagerImpl(context)
    }
}
