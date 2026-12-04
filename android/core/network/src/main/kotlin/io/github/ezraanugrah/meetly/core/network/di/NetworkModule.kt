package io.github.ezraanugrah.meetly.core.network.di

import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import io.github.ezraanugrah.meetly.core.network.AuthInterceptor
import io.github.ezraanugrah.meetly.core.network.BuildConfig
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.RefreshApi
import io.github.ezraanugrah.meetly.core.network.TokenAuthenticator
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.TimeUnit
import javax.inject.Qualifier
import javax.inject.Singleton

/** The client without auth handling, used for token refresh. */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class PlainClient

@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {
    @Provides
    @Singleton
    fun provideJson(): Json = Json {
        ignoreUnknownKeys = true // API rule: clients ignore unknown fields
        explicitNulls = false
        coerceInputValues = true
    }

    @Provides
    @Singleton
    @PlainClient
    fun providePlainClient(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build()

    @Provides
    @Singleton
    fun provideRefreshApi(@PlainClient client: OkHttpClient, json: Json): RefreshApi =
        retrofit(client, json).create(RefreshApi::class.java)

    @Provides
    @Singleton
    fun provideClient(
        @PlainClient plain: OkHttpClient,
        authInterceptor: AuthInterceptor,
        authenticator: TokenAuthenticator,
    ): OkHttpClient = plain.newBuilder()
        .addInterceptor(authInterceptor)
        .authenticator(authenticator)
        .build()

    @Provides
    @Singleton
    fun provideMeetlyApi(client: OkHttpClient, json: Json): MeetlyApi =
        retrofit(client, json).create(MeetlyApi::class.java)

    fun retrofit(client: OkHttpClient, json: Json, baseUrl: String = BuildConfig.API_BASE_URL): Retrofit =
        Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
}
