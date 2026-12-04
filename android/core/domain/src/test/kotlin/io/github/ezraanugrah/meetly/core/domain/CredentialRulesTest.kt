package io.github.ezraanugrah.meetly.core.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CredentialRulesTest {
    @Test
    fun email() {
        assertEquals(FieldProblem.Required, CredentialRules.email("  "))
        assertEquals(FieldProblem.InvalidEmail, CredentialRules.email("ana"))
        assertEquals(FieldProblem.InvalidEmail, CredentialRules.email("ana@host"))
        assertEquals(FieldProblem.InvalidEmail, CredentialRules.email("ana putri@mail.com"))
        assertNull(CredentialRules.email(" ana.putri@mail.co.id "))
    }

    @Test
    fun newPasswordCountsCodePointsLikeTheServer() {
        assertEquals(FieldProblem.Required, CredentialRules.newPassword(""))
        assertEquals(FieldProblem.PasswordTooShort, CredentialRules.newPassword("1234567"))
        // 7 emoji are 14 UTF-16 chars but only 7 code points.
        assertEquals(FieldProblem.PasswordTooShort, CredentialRules.newPassword("🔑".repeat(7)))
        assertNull(CredentialRules.newPassword("🔑".repeat(8)))
        assertNull(CredentialRules.newPassword("a".repeat(128)))
        assertEquals(FieldProblem.PasswordTooLong, CredentialRules.newPassword("a".repeat(129)))
    }

    @Test
    fun displayNameAndConfirmation() {
        assertEquals(FieldProblem.Required, CredentialRules.displayName("   "))
        assertNull(CredentialRules.displayName(" Ana "))
        assertEquals(FieldProblem.NameTooLong, CredentialRules.displayName("a".repeat(61)))
        assertEquals(FieldProblem.PasswordsDiffer, CredentialRules.passwordConfirmation("abc", "abd"))
        assertNull(CredentialRules.passwordConfirmation("abc", "abc"))
    }
}
