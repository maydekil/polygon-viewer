package domain

type Polygon struct {
	DataID   int64  `json:"dataId"`
	Code     string `json:"code"`
	Type     int64  `json:"type"`
	Level    int64  `json:"level"`
	EffectTm string `json:"effectTm"`
	IsChange int64  `json:"isChange"`
	WKT      string `json:"wkt"`
	ZnoCode  string `json:"znoCode"`
	State    int64  `json:"state"`
}
