package io.github.ezraanugrah.meetly.core.rtc

import com.twilio.audioswitch.AudioDevice
import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.livekit.android.events.DisconnectReason
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RtcMappingTest {
    @Test
    fun `reads the role and guest flag the API puts in the attributes`() {
        assertEquals(MeetingRole.Host, roleOf(mapOf("role" to "host", "memberId" to "1", "guest" to "false")))
        assertEquals(MeetingRole.Cohost, roleOf(mapOf("role" to "cohost")))
        assertEquals(MeetingRole.Participant, roleOf(mapOf("role" to "participant")))
        assertNull(roleOf(emptyMap()))
        assertNull(roleOf(mapOf("role" to "admin")))
        assertTrue(isGuest(mapOf("guest" to "true")))
        assertFalse(isGuest(mapOf("guest" to "false")))
        assertFalse(isGuest(emptyMap()))
    }

    @Test
    fun `falls back to the identity when the name is empty`() {
        assertEquals("Rina", displayNameOf(" Rina ", "m_1"))
        assertEquals("m_1", displayNameOf("  ", "m_1"))
        assertEquals("m_1", displayNameOf(null, "m_1"))
    }

    @Test
    fun `explains why the room closed`() {
        assertEquals(EndReason.EndedByHost, endReasonOf("ROOM_DELETED", leaving = false))
        assertEquals(EndReason.EndedByHost, endReasonOf("ROOM_CLOSED", leaving = false))
        assertEquals(EndReason.Removed, endReasonOf("PARTICIPANT_REMOVED", leaving = false))
        assertEquals(EndReason.Left, endReasonOf("CLIENT_INITIATED", leaving = false))
        assertEquals(EndReason.Failed, endReasonOf("JOIN_FAILURE", leaving = false))
        assertEquals(EndReason.ConnectionLost, endReasonOf("SIGNAL_CLOSE", leaving = false))
        assertEquals(EndReason.ConnectionLost, endReasonOf("CONNECTION_TIMEOUT", leaving = false))
        assertEquals(EndReason.ConnectionLost, endReasonOf(null, leaving = false))
        // Leaving wins over whatever the server reports at the same time.
        assertEquals(EndReason.Left, endReasonOf("ROOM_DELETED", leaving = true))
    }

    @Test
    fun `the reason names used exist in the SDK`() {
        val names = DisconnectReason.entries.map { it.name }.toSet()
        listOf("ROOM_DELETED", "ROOM_CLOSED", "PARTICIPANT_REMOVED", "CLIENT_INITIATED", "JOIN_FAILURE")
            .forEach { assertTrue("$it is not a LiveKit DisconnectReason", it in names) }
    }

    @Test
    fun `maps the audio devices of audioswitch`() {
        assertEquals(AudioOutput.Speaker, audioOutputOf(AudioDevice.Speakerphone::class.java.simpleName))
        assertEquals(AudioOutput.Earpiece, audioOutputOf(AudioDevice.Earpiece::class.java.simpleName))
        assertEquals(AudioOutput.WiredHeadset, audioOutputOf(AudioDevice.WiredHeadset::class.java.simpleName))
        assertEquals(AudioOutput.Bluetooth, audioOutputOf(AudioDevice.BluetoothHeadset::class.java.simpleName))
        assertNull(audioOutputOf("Unknown"))
    }

    @Test
    fun `features the loudest other speaker, else this device`() {
        assertEquals("m_2", activeSpeakerOf(listOf("m_1" to true, "m_2" to false, "m_3" to false)))
        assertEquals("m_1", activeSpeakerOf(listOf("m_1" to true)))
        assertNull(activeSpeakerOf(emptyList()))
    }
}
