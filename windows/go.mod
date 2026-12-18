module wakeysite

go 1.21

require (
	github.com/jezek/xgb v1.3.1
	golang.org/x/image v0.19.0
)

require golang.org/x/text v0.17.0 // indirect

replace golang.org/x/image => github.com/golang/image v0.19.0

replace golang.org/x/text => github.com/golang/text v0.17.0
