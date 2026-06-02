package validate

import "regexp"

var nepalPAN = regexp.MustCompile(`^[0-9]{9}$`)

func ValidatePAN(country string, pan string, isCashCustomer bool) (required bool, ok bool) {
	// FR-010..FR-017, BR-003
	// Country drives strictness; cash customer is the explicit exception.
	if isCashCustomer {
		return false, true
	}

	if normalizeCountry(country) == "nepal" {
		// mandatory + strict
		if pan == "" {
			return true, false
		}
		return true, nepalPAN.MatchString(pan)
	}

	// foreign: optional, any format/length
	return false, true
}

func normalizeCountry(country string) string {
	// small normalization; frontend should send "Nepal" for local.
	if country == "" {
		return ""
	}
	// cheap lower-casing without locale concerns
	b := []byte(country)
	for i := range b {
		if b[i] >= 'A' && b[i] <= 'Z' {
			b[i] = b[i] + ('a' - 'A')
		}
	}
	return string(b)
}

