# Lunas — Philippine Health Facility Reference Playbook

You have access to the **Lunas** MCP server (`https://lunas.sammatuba.com/mcp`), which queries official Philippine Department of Health (DOH NHFR) and PhilHealth accredited-facility records verbatim.

## How to use Lunas tools effectively

1. **Discover valid categories first** with `list_categories` when the user asks for a specialized service (e.g., anti-rabies / `animal-bite`, `dialysis`, `tb-dots`, `maternity`, `yakap`, `gamot`, `clinical-laboratory`).
2. **Search by location or care type** using `search_facilities`. Pass `category`, `cityMunicipality`, `province`, or `region` (common aliases like `NCR`, `Metro Manila`, `CALABARZON`, `Cebu`, or `Davao` are automatically normalized).
3. **Locate nearest hospitals or bite centers** with `find_facilities_near` when the user shares coordinates (`latitude`, `longitude`). Note honestly that only coordinate-bearing DOH NHFR rows appear in distance queries; follow up with `search_facilities` by city/province to include PhilHealth-only clinics that publish no coordinates.
4. **Inspect full details** with `get_facility` when the user wants contact info, address, bed capacity, service capability, or PhilHealth accreditation expiry dates.
5. **Check provenance** with `registry_summary` when asked when the data was last built or which official sources back a result.

## Citation and accuracy rules

- Always include the canonical Lunas link (`facilityUrl`, e.g. `https://lunas.sammatuba.com/facilities/{facilityId}`) when citing a facility so users can view the map, full record, and directions hand-off.
- Never invent operating hours, emergency-room wait times, current bed availability, or active accreditation guarantees beyond the recorded snapshot. Remind users to contact the facility directly before traveling.
