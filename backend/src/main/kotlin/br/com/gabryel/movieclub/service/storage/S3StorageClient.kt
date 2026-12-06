package br.com.gabryel.movieclub.service.storage

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider
import software.amazon.awssdk.core.sync.RequestBody
import software.amazon.awssdk.regions.Region
import software.amazon.awssdk.services.s3.S3Client
import software.amazon.awssdk.services.s3.model.PutObjectRequest
import software.amazon.awssdk.services.s3.model.S3Exception
import java.net.URI
import kotlin.uuid.Uuid

/** Thin wrapper around the AWS S3 SDK. [endpointUrl] is set only for local dev against MinIO (see
 * docker-compose.yml); left unset, this talks to real AWS S3 with its default endpoint. */
class S3StorageClient(
    accessKeyId: String? = null,
    secretAccessKey: String? = null,
    private val region: String,
    private val bucketName: String,
    endpointUrl: String? = null,
    private val publicBaseUrl: String? = null,
) {
    private val client: S3Client = S3Client.builder()
        .region(Region.of(region))
        .also { builder ->
            // Explicit keys are only set for local dev against MinIO, which has no IAM/instance-metadata concept
            // of its own. Left unset, this defaults to the SDK's DefaultCredentialsProvider chain -- passing blank
            // strings to StaticCredentialsProvider instead threw at construction time, taking down app boot.
            builder.credentialsProvider(
                if (!accessKeyId.isNullOrBlank() && !secretAccessKey.isNullOrBlank()) {
                    StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKeyId, secretAccessKey))
                } else {
                    DefaultCredentialsProvider.builder().build()
                },
            )
        }
        .also { builder ->
            if (!endpointUrl.isNullOrBlank()) {
                builder.endpointOverride(URI.create(endpointUrl))
                // MinIO doesn't support AWS's virtual-hosted-style bucket addressing -- path-style is what works.
                builder.forcePathStyle(true)
            }
        }
        .build()

    /** Uploads [bytes] under a fresh, unguessable key inside [keyPrefix] and returns that key (not a URL -- see
     * [publicUrlFor]). Lazily creates the bucket first so a fresh MinIO container works without a separate setup
     * step; a real deployment's bucket already exists, so that check is a no-op. */
    fun upload(keyPrefix: String, bytes: ByteArray, contentType: String): String {
        ensureBucketExists()
        val key = "$keyPrefix/${Uuid.random()}"
        client.putObject(
            PutObjectRequest.builder().bucket(bucketName).key(key).contentType(contentType).build(),
            RequestBody.fromBytes(bytes),
        )
        return key
    }

    /** [publicBaseUrl] set (local MinIO) means path-style (`base/bucket/key`); unset (real AWS) means the
     * standard virtual-hosted form (`bucket.s3.region.amazonaws.com/key`). */
    fun publicUrlFor(key: String): String {
        val base = publicBaseUrl?.trimEnd('/')
        return if (base != null) "$base/$bucketName/$key" else "https://$bucketName.s3.$region.amazonaws.com/$key"
    }

    /** Also applies a public-read bucket policy -- a photo needs to load directly in an `<img src>`, and a
     * freshly-created bucket defaults to private. A real S3 account with "Block Public Access" enabled (the
     * modern default) will reject this; that's a deliberate account-level guard this app doesn't work around. */
    private fun ensureBucketExists() {
        try {
            client.headBucket { it.bucket(bucketName) }
        } catch (e: S3Exception) {
            if (e.statusCode() != 404) throw e
            client.createBucket { it.bucket(bucketName) }
            client.putBucketPolicy { it.bucket(bucketName).policy(publicReadPolicy(bucketName)) }
        }
    }

    private fun publicReadPolicy(bucket: String) =
        """
        {
          "Version": "2012-10-17",
          "Statement": [{
            "Effect": "Allow",
            "Principal": "*",
            "Action": "s3:GetObject",
            "Resource": "arn:aws:s3:::$bucket/*"
          }]
        }
        """.trimIndent()
}
