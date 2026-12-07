package io.github.ezraanugrah.meetly.feature.meeting

import io.github.ezraanugrah.meetly.core.designsystem.component.videoGridShape
import io.github.ezraanugrah.meetly.core.testing.localParticipant
import io.github.ezraanugrah.meetly.core.testing.remoteParticipant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Design System §7: gallery shapes, pages of 6 with this device first, speaker view choice. */
class RoomLayoutTest {
    @Test
    fun `gallery shapes in portrait and landscape`() {
        val portrait = (1..6).map { videoGridShape(it, landscape = false) }
        assertEquals(listOf(1 to 1, 1 to 2, 2 to 2, 2 to 2, 2 to 3, 2 to 3), portrait)
        val landscape = (1..6).map { videoGridShape(it, landscape = true) }
        assertEquals(listOf(1 to 1, 2 to 1, 2 to 2, 2 to 2, 3 to 2, 3 to 2), landscape)
    }

    @Test
    fun `seven to ten people are paged by six, this device on page one`() {
        val people = (1..9).map { remoteParticipant(it) } + localParticipant()
        val pages = galleryPages(people)
        assertEquals(listOf(6, 4), pages.map { it.size })
        assertTrue(pages[0][0].isLocal)
        assertEquals(1, galleryPages(listOf(localParticipant())).size)
        assertTrue(galleryPages(emptyList()).isEmpty())
    }

    @Test
    fun `speaker view features the pinned, else the last speaker, else someone else`() {
        val people = listOf(localParticipant(), remoteParticipant(1), remoteParticipant(2))
        assertEquals("m_remote2", featuredParticipant(people, pinnedId = "m_remote2", speakerId = "m_remote1")?.id)
        assertEquals("m_remote1", featuredParticipant(people, pinnedId = null, speakerId = "m_remote1")?.id)
        assertEquals("m_remote1", featuredParticipant(people, pinnedId = "gone", speakerId = null)?.id)
        assertEquals("m_local", featuredParticipant(listOf(localParticipant()), null, null)?.id)
        assertNull(featuredParticipant(emptyList(), null, null))
    }

    @Test
    fun `elapsed time in the top bar`() {
        assertEquals("0:00", formatElapsed(0))
        assertEquals("1:05", formatElapsed(65_000))
        assertEquals("1:02:05", formatElapsed(3_725_000))
    }
}
