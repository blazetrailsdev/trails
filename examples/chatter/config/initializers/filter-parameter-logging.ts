// The parameters filtered from the log file are set in config/application.ts.
//
// ActiveRecord::Base reads config.filterParameters before the files in config/initializers run. A parameter
// added here would be filtered from the log file but not from the output of inspecting a record.
