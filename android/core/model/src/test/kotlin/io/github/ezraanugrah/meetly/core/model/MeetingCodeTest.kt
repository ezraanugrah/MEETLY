package io.github.ezraanugrah.meetly.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MeetingCodeTest {

    @Test
    fun `accepts plain, spaced and dashed input`() {
        listOf("1234567890", "123 456 7890", "123-456-7890", "  123 456-7890  ").forEach { input ->
            assertEquals(input, "1234567890", MeetingCode.parse(input)?.digits)
        }
    }

    @Test
    fun `accepts a pasted link that ends with the ID`() {
        assertEquals("9876543210", MeetingCode.parse("https://meetly.example/j/9876543210")?.digits)
        assertEquals("9876543210", MeetingCode.parse("Gabung rapat: 987 654 3210")?.digits)
    }

    @Test
    fun `rejects wrong length, leading zero and non digits`() {
        listOf("", "123456789", "12345678901", "0123456789", "abcdefghij", "12345 6789x", "١٢٣٤٥٦٧٨٩٠")
            .forEach { input -> assertNull(input, MeetingCode.parse(input)) }
    }

    @Test
    fun `formats as 3-3-4 groups`() {
        assertEquals("123 456 7890", MeetingCode.parse("1234567890")?.formatted)
        assertEquals("123 456 7890", MeetingCode.parse("1234567890").toString())
    }

    @Test
    fun `formats partial input while typing`() {
        assertEquals("", MeetingCode.formatPartial(""))
        assertEquals("12", MeetingCode.formatPartial("12"))
        assertEquals("123 4", MeetingCode.formatPartial("1234"))
        assertEquals("123 456 7", MeetingCode.formatPartial("123-4567"))
        assertEquals("123 456 7890", MeetingCode.formatPartial("12345678901234"))
        assertEquals("987 654 3210", MeetingCode.formatPartial("https://meetly.example/j/9876543210"))
    }

    @Test
    fun `validates digits strictly`() {
        assertTrue(MeetingCode.isValidDigits("1000000000"))
        assertFalse(MeetingCode.isValidDigits("0999999999"))
        assertFalse(MeetingCode.isValidDigits("123456789"))
    }
}
