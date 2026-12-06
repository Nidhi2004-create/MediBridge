const MedicineStock = require("../models/MedicineStock");

// GET /api/medicines
exports.getMedicines = async (req, res) => {
  try {
    const { patientId } = req.query;
    let query = {};
    if (patientId) query.patientId = patientId;

    let medicines = await MedicineStock.find(query).sort({ expiryDate: 1 });
    
    // If empty in DB, return standard initial medicines
    if (medicines.length === 0) {
      medicines = [
        { _id: "def_1", name: "Paracetamol 650mg", quantity: 24, expiryDate: "2026-10-15", timing: "After meals", dosage: "1 Tablet" },
        { _id: "def_2", name: "Metformin 500mg", quantity: 8, expiryDate: "2025-11-20", timing: "With lunch", dosage: "1 Tablet" },
        { _id: "def_3", name: "Telmisartan 40mg", quantity: 28, expiryDate: "2026-09-30", timing: "Morning after breakfast", dosage: "1 Tablet" },
        { _id: "def_4", name: "Atorvastatin 10mg", quantity: 30, expiryDate: "2026-08-30", timing: "Bedtime", dosage: "1 Tablet" },
        { _id: "def_5", name: "Cetirizine 10mg", quantity: 15, expiryDate: "2026-12-01", timing: "Night", dosage: "1 Tablet" }
      ];
    }

    res.json(medicines);
  } catch (error) {
    console.error("Get medicines error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};

// POST /api/medicines
exports.addMedicine = async (req, res) => {
  try {
    const { name, quantity, expiryDate, patientId, dosage, timing, instructions } = req.body;
    if (!name || !quantity) {
      return res.status(400).json({ success: false, message: "Medicine name and quantity are required" });
    }

    const defaultExpiry = new Date();
    defaultExpiry.setFullYear(defaultExpiry.getFullYear() + 1);

    const medicine = new MedicineStock({
      patientId: patientId || undefined,
      name,
      quantity: Number(quantity),
      expiryDate: expiryDate || defaultExpiry.toISOString().slice(0, 10),
      dosage: dosage || "1 Tablet",
      timing: timing || "As directed",
      instructions: instructions || "Take with water"
    });

    await medicine.save();
    res.status(201).json({ success: true, message: "Medicine added to stock", medicine });
  } catch (error) {
    console.error("Add medicine error:", error);
    res.status(500).json({ success: false, message: "Server Error: " + error.message });
  }
};

// POST /api/medicines/:id/take - Record dose taken and decrement stock
exports.takeDose = async (req, res) => {
  try {
    const { id } = req.params;
    const medicine = await MedicineStock.findById(id);
    if (!medicine) {
      return res.status(404).json({ success: false, message: "Medicine not found" });
    }

    if (medicine.quantity > 0) {
      medicine.quantity -= 1;
    }
    await medicine.save();

    res.json({
      success: true,
      message: `Dose of ${medicine.name} marked as taken. Remaining stock: ${medicine.quantity}`,
      medicine
    });
  } catch (error) {
    console.error("Take dose error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};

// PUT /api/medicines/:id
exports.updateMedicine = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, quantity, expiryDate, dosage, timing, instructions } = req.body;

    const updated = await MedicineStock.findByIdAndUpdate(
      id,
      {
        $set: {
          ...(name ? { name } : {}),
          ...(quantity !== undefined ? { quantity: Number(quantity) } : {}),
          ...(expiryDate ? { expiryDate } : {}),
          ...(dosage ? { dosage } : {}),
          ...(timing ? { timing } : {}),
          ...(instructions ? { instructions } : {})
        }
      },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: "Medicine not found" });
    }

    res.json({ success: true, message: "Medicine stock updated", medicine: updated });
  } catch (error) {
    console.error("Update medicine error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};

// DELETE /api/medicines/:id
exports.deleteMedicine = async (req, res) => {
  try {
    const { id } = req.params;
    await MedicineStock.findByIdAndDelete(id);
    res.json({ success: true, message: "Medicine removed from stock" });
  } catch (error) {
    console.error("Delete medicine error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};
