package io.github.ezraanugrah.meetly.core.network

import io.github.ezraanugrah.meetly.core.network.model.ProblemDto
import kotlinx.serialization.json.Json
import retrofit2.HttpException

/** Reads the problem-details body of an error response; `null` if it is not one. */
fun HttpException.problem(json: Json): ProblemDto? = try {
    response()?.errorBody()?.string()?.let { json.decodeFromString(ProblemDto.serializer(), it) }
} catch (_: Exception) {
    null
}
