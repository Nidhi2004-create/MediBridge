const express = require("express");
const router = express.Router();
const { 
  getMedicines, 
  addMedicine, 
  takeDose, 
  updateMedicine, 
  deleteMedicine 
} = require("../controllers/medicineController");

router.get("/", getMedicines);
router.post("/", addMedicine);
router.post("/:id/take", takeDose);
router.put("/:id", updateMedicine);
router.delete("/:id", deleteMedicine);

module.exports = router;
