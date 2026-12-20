package com.opticrowd.mobile.core.sync

import okhttp3.CertificatePinner
import okhttp3.OkHttpClient
import org.json.JSONObject
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Base64
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/** Venue trust belongs only to this event client. It never changes Android or AWS trust. */
class VenueConnection private constructor(val address: String, private val leaf: String) {
    fun asJson(): String = JSONObject().put("venue", address).put("leaf", leaf).toString()

    fun client(): AwsLiveClient {
        val bytes = Base64.getDecoder().decode(leaf)
        val cert = CertificateFactory.getInstance("X.509")
            .generateCertificate(bytes.inputStream()) as X509Certificate
        cert.checkValidity()
        require(cert.basicConstraints == -1 && cert.subjectAlternativeNames?.any {
            it[0] == 7 && it[1] == address
        } == true) { "Certificate does not match this venue." }
        val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
            load(null, null)
            setCertificateEntry("venue", cert)
        }
        val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        factory.init(store)
        val manager = factory.trustManagers.filterIsInstance<X509TrustManager>().single()
        val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(manager), null) }
        val builder = OkHttpClient.Builder()
            .sslSocketFactory(tls.socketFactory, manager)
            .certificatePinner(CertificatePinner.Builder().add(address, CertificatePinner.pin(cert)).build())
            .followRedirects(false)
            .followSslRedirects(false)
        return AwsLiveClient(apiBaseUrl = "https://$address:5182", transport = builder)
    }

    companion object {
        fun parse(raw: String): VenueConnection? {
            if (!raw.trim().startsWith("{")) return null
            val obj = JSONObject(raw)
            if (!obj.has("venue") && !obj.has("leaf")) return null
            val address = obj.getString("venue")
            val octets = address.split('.').map { it.toInt() }
            require(octets.size == 4 && octets.all { it in 0..255 } && octets.joinToString(".") == address)
            require(octets[0] == 10 || (octets[0] == 172 && octets[1] in 16..31) ||
                (octets[0] == 192 && octets[1] == 168)) { "Private venue Wi-Fi required." }
            val leaf = obj.getString("leaf")
            require(leaf.length in 128..2048)
            return VenueConnection(address, leaf)
        }
    }
}
