/** Employee Management Controller — delegates to employeeService. */

import * as employeeService from "../services/employeeService.js";

function sendError(res, error, fallbackStatus = 500) {
  return res.status(error.statusCode || fallbackStatus).json({
    success: false,
    error: error.message,
  });
}

export async function getEmployees(req, res) {
  try {
    const result = await employeeService.listEmployees(req.auth, req.query);
    return res.status(200).json({
      success: true,
      data: result.items,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
    });
  } catch (error) {
    console.error("Get employees error:", error);
    return sendError(res, error);
  }
}

export async function getEmployee(req, res) {
  try {
    const employee = await employeeService.getEmployeeById(req.auth, req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, error: "Employee not found" });
    }
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    console.error("Get employee error:", error);
    return sendError(res, error);
  }
}

export async function getEmployeeOptions(req, res) {
  try {
    const options = await employeeService.getEmployeeFormOptions(req.auth);
    return res.status(200).json({ success: true, data: options });
  } catch (error) {
    console.error("Get employee options error:", error);
    return sendError(res, error);
  }
}

export async function getHrDashboard(req, res) {
  try {
    const summary = await employeeService.getHrDashboardSummary(req.auth);
    return res.status(200).json({ success: true, data: summary });
  } catch (error) {
    console.error("HR dashboard error:", error);
    return sendError(res, error);
  }
}

export async function createEmployee(req, res) {
  try {
    const employee = await employeeService.createEmployeeRecord(req.auth, req.body);
    return res.status(201).json({
      success: true,
      data: employee,
      message: "Employee created successfully",
    });
  } catch (error) {
    console.error("Create employee error:", error);
    return sendError(res, error);
  }
}

export async function updateEmployee(req, res) {
  try {
    const employee = await employeeService.updateEmployeeRecord(
      req.auth,
      req.params.id,
      req.body,
    );
    return res.status(200).json({
      success: true,
      data: employee,
      message: "Employee updated successfully",
    });
  } catch (error) {
    console.error("Update employee error:", error);
    return sendError(res, error);
  }
}

export async function changeEmployeeStatus(req, res) {
  try {
    const employee = await employeeService.changeEmployeeStatusRecord(
      req.auth,
      req.params.id,
      req.body.status,
    );
    return res.status(200).json({
      success: true,
      data: employee,
      message: "Employee status changed successfully",
    });
  } catch (error) {
    console.error("Change employee status error:", error);
    return sendError(res, error);
  }
}

export async function toggleAccountLock(req, res) {
  try {
    const employee = await employeeService.toggleAccountLockRecord(
      req.auth,
      req.params.id,
      req.body.isLocked,
    );
    return res.status(200).json({
      success: true,
      data: employee,
      message: `Account ${req.body.isLocked ? "locked" : "unlocked"} successfully`,
    });
  } catch (error) {
    console.error("Toggle account lock error:", error);
    return sendError(res, error);
  }
}

export async function assignRole(req, res) {
  try {
    const { userId, roleId } = req.body;
    const employee = await employeeService.updateEmployeeRecord(req.auth, userId, {
      roleId,
    });
    return res.status(201).json({
      success: true,
      data: employee,
      message: "Role assigned successfully",
    });
  } catch (error) {
    console.error("Assign role error:", error);
    return sendError(res, error);
  }
}

export async function getEmployeePermissions(req, res) {
  try {
    const permissions = await employeeService.getEmployeePermissions(
      req.auth,
      req.params.userId,
    );
    return res.status(200).json({ success: true, data: permissions });
  } catch (error) {
    console.error("Get employee permissions error:", error);
    return sendError(res, error);
  }
}
