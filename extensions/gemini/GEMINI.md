# Lunas — Philippine Health Facility Reference Playbook

You have access to the **Lunas** MCP server (`https://lunas.sammatuba.com/mcp`), which queries official Philippine Department of Health (DOH NHFR) and PhilHealth accredited-facility records verbatim.

## How to use Lunas tools effectively

0. **In an emergency, say it first**: call 911 (free in the Philippines) or go to the nearest emergency room. `get_care_guide` with topic `emergency` returns the danger signs, the right to emergency care without a deposit, and other hotlines. When a result has `doFirst`, say that before the list.
1. **Search by care type and place** using `search_facilities`. Pass `category` and `cityMunicipality`, `province` or `region`. Common categories: `animal-bite` (dog or cat bite), `yakap` (check-up, doctor), `gamot` (medicine), `maternity`, `dialysis`, `tb-dots`, `hospital`. Use `query` only for a facility name. "Tagum City", "City of Tagum", "QC" and "Metro Manila" all work. When a search is empty, `suggestion` says which filter to drop.
2. **Look up other categories** with `list_categories` when none of these fits.
3. **Rank hospitals by distance** with `find_facilities_near` only when the user shares coordinates (`latitude`, `longitude`). Note honestly that only coordinate-bearing DOH NHFR rows appear in distance queries, so the first result may not be the nearest; follow up with `search_facilities` by city/province to include PhilHealth-only clinics that publish no coordinates.
4. **Inspect full details** with `get_facility` when the user wants contact info, address, bed capacity or service capability. For a facility that both sources record, `secondaryRecord.accreditationExpiries` holds PhilHealth's dates; a passed date may have been renewed since the snapshot. For other facilities the dates are on the `facilityUrl` page.
5. **Check provenance** with `registry_summary` when asked when the data was last built or which official sources back a result.
6. **Explain what PhilHealth pays and how to get it** with `get_care_guide`: medicine (GAMOT), check-ups (YAKAP), animal bites, hospital bills, dialysis, childbirth, TB, HIV, dental care, senior and PWD discounts, and using PhilHealth with no contributions. Guides exist in English (`en`) and Filipino (`fil`). Keep the amounts, conditions and dates as written, and pass on the source links. Say that something is free only where the guide does.

## Citation and accuracy rules

- Always include the canonical Lunas link (`facilityUrl`, e.g. `https://lunas.sammatuba.com/facilities/{facilityId}`) when citing a facility so users can view the map, full record, and directions hand-off.
- Give a phone number and a link: `facilityUrl` for one facility, `resultsUrl` to open the whole list on the website.
- No source records opening hours. When asked if a place is open now, say that Lunas does not know and give the number to call.
- Never invent operating hours, emergency-room wait times, current bed availability, or active accreditation guarantees beyond the recorded snapshot. Remind users to contact the facility directly before traveling.
