package io.github.ezraanugrah.meetly.core.designsystem.component

import org.junit.Assert.assertEquals
import org.junit.Test

class MeetingIdDigitsTest {

    @Test
    fun `keeps digits only, at most ten`() {
        assertEquals("123", meetingIdDigits("1a2-3"))
        assertEquals("1234567890", meetingIdDigits("12345678901234"))
        assertEquals("", meetingIdDigits("abc"))
    }

    @Test
    fun `reduces a pasted link or sentence to the meeting ID`() {
        assertEquals("9876543210", meetingIdDigits("https://meetly.example/j/9876543210"))
        assertEquals("9876543210", meetingIdDigits("Room 7 — join 987 654 3210"))
    }

    @Test
    fun `initials come from the first two words`() {
        assertEquals("RP", initialsOf("Rina Putri Sari"))
        assertEquals("B", initialsOf("  budi "))
        assertEquals("", initialsOf(""))
    }
}
