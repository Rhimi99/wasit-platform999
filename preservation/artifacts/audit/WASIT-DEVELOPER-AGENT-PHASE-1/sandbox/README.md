# Competency sandbox (synthetic)

Five small modules that imitate WASIT-style code (pagination, ownership checks,
money rounding, async data access, order state). Each contains **one** planted
defect and ships with a test file that passes *despite* the defect.

This directory is outside the WASIT repository on purpose: the competency test
must not modify the project.
