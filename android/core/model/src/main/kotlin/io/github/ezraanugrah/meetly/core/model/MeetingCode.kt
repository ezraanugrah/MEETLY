package io.github.ezraanugrah.meetly.core.model

/**
 * A Meetly meeting ID: exactly 10 digits, the first one 1–9 (docs/DATABASE.md §6).
 *
 * People type it with or without spaces or dashes, or paste a link that ends with it.
 * It is shown and read aloud as `123 456 7890`.
 */
@JvmInline
value class MeetingCode private constructor(val digits: String) {

    /** The ID grouped as 3-3-4 digits, e.g. `123 456 7890`. */
    val formatted: String
        get() = group(digits)

    override fun toString(): String = formatted

    companion object {
        const val LENGTH = 10

        private val trailingCode = Regex("""([0-9][0-9 \-]*[0-9])\s*$""")

        /** Parses typed or pasted input; returns null when it is not a valid meeting ID. */
        fun parse(input: String): MeetingCode? {
            val candidate = trailingCode.find(input.trim())?.groupValues?.get(1) ?: return null
            val digits = candidate.filter { it in '0'..'9' }
            return if (isValidDigits(digits)) MeetingCode(digits) else null
        }

        /** True when [digits] is exactly 10 ASCII digits and does not start with 0. */
        fun isValidDigits(digits: String): Boolean =
            digits.length == LENGTH && digits[0] in '1'..'9' && digits.all { it in '0'..'9' }

        /**
         * Formats input while the user types: keeps at most 10 digits and groups them 3-3-4.
         * A pasted link or text that ends with a valid ID becomes that ID.
         */
        fun formatPartial(input: String): String {
            parse(input)?.let { return it.formatted }
            val digits = input.filter { it in '0'..'9' }.take(LENGTH)
            return group(digits)
        }

        private fun group(digits: String): String = buildString {
            digits.forEachIndexed { index, c ->
                if (index == 3 || index == 6) append(' ')
                append(c)
            }
        }
    }
}
