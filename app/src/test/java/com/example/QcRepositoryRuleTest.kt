package com.example

import com.example.base.FirestoreEmulatorTestBase
import com.example.data.model.BoardRecord
import com.example.data.model.Product
import com.example.data.repository.QcRepository
import com.google.firebase.Timestamp
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class QcRepositoryRuleTest : FirestoreEmulatorTestBase() {

  @Test
  fun testCreateAndReadProduct() = runBlocking {
    val uid = signInTestUser("engineer@onestech.com")
    val repository = QcRepository(firestore)

    repository.addProduct("IMB-142", listOf("SMT", "Through-Hole"), 1)

    val products = repository.observeProducts().first()
    assertTrue(products.any { it.name == "IMB-142" })
  }

  @Test
  fun testCreateBoardRecord() = runBlocking {
    val uid = signInTestUser("tech1@onestech.com")
    val repository = QcRepository(firestore)

    val record = BoardRecord(
      productId = "prod_1",
      productName = "IMB-142",
      boardSerial = "SN-2026-001",
      entryTime = Timestamp.now(),
      technicianName = "نعيمة (فني 1)",
      technicianId = "tech_1",
      userId = uid,
      isCompleted = true
    )

    repository.addBoardRecord(record)

    val records = repository.observeBoardRecords().first()
    assertTrue(records.any { it.boardSerial == "SN-2026-001" })
  }

  @Test
  fun testUnauthenticatedAccessFails() = runBlocking {
    auth.signOut()
    val repository = QcRepository(firestore)

    try {
      repository.addProduct("IMB-142", listOf("SMT"), 1)
      fail("Expected exception for unauthenticated write")
    } catch (e: Exception) {
      assertTrue(e.message?.contains("يجب تسجيل الدخول") == true || e is FirebaseFirestoreException)
    }
  }
}
